// Startprüfung ohne Module (läuft vor app.js): Startet das Programm nicht – etwa weil der Offline-Cache alte
// und neue Programmdateien mischt –, werden einmal automatisch nur die Programmdateien (Service Worker und
// Caches mit Präfix ekg-logger-) entfernt und die Seite neu geladen. Messdaten (IndexedDB) bleiben unberührt.
// Hilft das nicht, erscheint ein roter Kasten mit der Fehlermeldung.
(function () {
  'use strict';
  var errs = [];
  var base = new URL('./', location.href).href;
  window.addEventListener('error', function (e) {
    var t = e.target;
    if (t && t !== window && (t.src || t.href)) errs.push('Datei nicht geladen: ' + String(t.src || t.href).replace(base, ''));
    else errs.push((e.message || 'Fehler') + (e.filename ? ' (' + e.filename.replace(base, '') + ':' + e.lineno + ')' : ''));
  }, true);
  window.addEventListener('unhandledrejection', function (e) { var r = e.reason; errs.push(String((r && r.message) || r)); });

  // Programmdateien und Version aus sw.js (immer frisch vom Server)
  function shell() {
    return fetch('sw.js', { cache: 'no-store' }).then(function (r) { return r.text(); }).then(function (t) {
      var m = t.match(/const SHELL = (\[[\s\S]*?\]);/), v = t.match(/PREFIX \+ '([^']+)'/);
      return { files: m ? JSON.parse(m[1].replace(/'/g, '"')) : [], version: v ? v[1] : '?' };
    }).catch(function () { return { files: [], version: 'sw.js nicht erreichbar' }; });
  }
  // jede Datei einzeln abrufen; was nicht ankommt, wird gemeldet
  function probe(files) {
    return Promise.all(files.filter(function (f) { return f !== './'; }).map(function (f) {
      return fetch(f, { cache: 'no-store' }).then(function (r) { return r.ok ? null : f + ': HTTP ' + r.status; },
        function () { return f + ': gesperrt oder nicht erreichbar'; });
    })).then(function (rs) { return rs.filter(Boolean); });
  }

  function repair() {
    var jobs = [];
    if ('serviceWorker' in navigator) {
      jobs.push(navigator.serviceWorker.getRegistrations().then(function (rs) {
        return Promise.all(rs.filter(function (r) { return r.scope.indexOf(base) === 0 || base.indexOf(r.scope) === 0; })
          .map(function (r) { return r.unregister(); }));
      }));
    }
    if (window.caches) {
      jobs.push(caches.keys().then(function (ks) {
        return Promise.all(ks.filter(function (k) { return k.indexOf('ekg-logger-') === 0; }).map(function (k) { return caches.delete(k); }));
      }));
    }
    return Promise.all(jobs).catch(function () {})
      // HTTP-Cache des Browsers mit frischen Dateien überschreiben, sonst kommen bis zu 10 min alte Dateien zurück
      .then(shell).then(function (s) {
        return Promise.all(s.files.map(function (f) { return fetch(f, { cache: 'reload' }).catch(function () {}); }));
      }).catch(function () {}).then(function () { location.reload(); });
  }
  window.__ekgRepair = repair;

  function box() {
    var d = document.createElement('div');
    d.id = 'boot-error';
    d.setAttribute('role', 'alert');
    var s = d.style;
    s.background = '#fdecea'; s.color = '#191919'; s.border = '2px solid #b3261e'; s.borderRadius = '10px';
    s.margin = '12px'; s.padding = '12px'; s.font = '15px/1.4 system-ui, sans-serif';
    var h = document.createElement('b'); h.textContent = 'Die App konnte nicht starten.'; d.appendChild(h);
    var p = document.createElement('p');
    p.textContent = 'Deine gespeicherten Messungen sind davon nicht betroffen. Bitte diese Meldung weitergeben:';
    d.appendChild(p);
    var pre = document.createElement('pre');
    pre.style.whiteSpace = 'pre-wrap'; pre.style.fontSize = '12px';
    var cv = navigator.userAgent.match(/Chrome\/[\d.]+/);
    pre.textContent = (errs.length ? errs.join('\n') : 'keine Fehlermeldung (Programm nicht ausgeführt)') + '\n' + (cv ? cv[0] : navigator.userAgent) + '\nprüfe Dateien …';
    d.appendChild(pre);
    shell().then(function (s) {
      return probe(s.files).then(function (bad) {
        pre.textContent = pre.textContent.replace('prüfe Dateien …', 'Version ' + s.version + (bad.length ? '\nNicht angekommen:\n' + bad.join('\n') : '\nAlle Programmdateien erreichbar.'));
      });
    });
    var hint = document.createElement('p');
    hint.textContent = 'Häufige Ursache bei „Datei nicht geladen“: ein Werbe- oder Tracking-Blocker (z. B. in Brave, einer Blocker-App oder einem privaten DNS). Für diese Seite ausschalten und neu laden.';
    d.appendChild(hint);
    var b = document.createElement('button');
    b.textContent = 'Programmdateien neu laden (Daten bleiben)';
    b.onclick = repair;
    d.appendChild(b);
    document.body.insertBefore(d, document.body.firstChild);
  }

  // Modul-Skripte laufen vor DOMContentLoaded; ist app.js dann nicht durchgelaufen, ist der Start gescheitert.
  document.addEventListener('DOMContentLoaded', function () {
    setTimeout(function () {
      if (window.__ekgReady) { sessionStorage.removeItem('ekg-repair'); return; }
      if (!sessionStorage.getItem('ekg-repair')) { sessionStorage.setItem('ekg-repair', '1'); repair(); return; }
      box();
    }, 0);
  });
})();
