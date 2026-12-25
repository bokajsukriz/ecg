// Darstellung: automatisch (wie das Handy), immer hell oder immer dunkel. Läuft vor dem ersten Zeichnen, damit nichts aufblitzt.
// Statt die dunklen Farben im CSS doppelt zu führen, werden die Media-Regeln für „dunkel“ fest ein- oder ausgeschaltet.
(function () {
  'use strict';
  var KEY = 'ekg-theme', DARK = '(prefers-color-scheme: dark)', LIGHT = '(prefers-color-scheme: light)';
  var found = null;
  function collect() {
    var out = [];
    Array.prototype.forEach.call(document.styleSheets, function (s) {
      Array.prototype.forEach.call(s.cssRules, function (r) { if (r.media && r.media.mediaText === DARK) out.push({ dark: true, set: function (m) { r.media.mediaText = m; } }); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (m) {
      if (m.media === DARK || m.media === LIGHT) out.push({ dark: m.media === DARK, set: function (t) { m.media = t; } });
    });
    return out;
  }
  function get() { try { var t = localStorage.getItem(KEY); return t === 'hell' || t === 'dunkel' ? t : 'auto'; } catch (e) { return 'auto'; } }
  function apply(t) {
    found = found || collect();
    found.forEach(function (x) { x.set(t === 'auto' ? (x.dark ? DARK : LIGHT) : x.dark === (t === 'dunkel') ? 'all' : 'not all'); });
    document.documentElement.style.colorScheme = t === 'auto' ? '' : t === 'dunkel' ? 'dark' : 'light';
  }
  window.ekgTheme = {
    get: get,
    set: function (t) { try { if (t === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch (e) { /* gesperrt: gilt bis zum Schließen */ } apply(t); },
  };
  if (get() !== 'auto') apply(get());
})();
