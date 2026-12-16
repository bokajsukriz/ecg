const o = document.getElementById('o'); const log = (s) => { o.textContent += s + '\n'; };
const t0 = performance.now(); let tl = t0; const lap = (l) => { const n = performance.now(); log(`${l}: ${((n - tl) / 1000).toFixed(2)} s`); tl = n; };
try {
  const { loadPyodide } = await import('./pyodide/pyodide.mjs'); // Spike: Pyodide 314.0.8, selbst gehostet
  const py = await loadPyodide({ indexURL: new URL('./pyodide/', location.href).href }); lap('Kern');
  const need = (await (await fetch('need.txt')).text()).trim().split('\n');
  await py.loadPackage(need.map((f) => new URL('./pyodide/' + f, location.href).href)); lap('Pakete');
  py.unpackArchive(await (await fetch('neurokit2-0.3.0-py3-none-any.whl')).arrayBuffer(), 'wheel', { extractDir: '/lib/python3.14/site-packages' });
  py.FS.writeFile('/home/pyodide/kardio_report.py', new Uint8Array(await (await fetch('kardio_report.py')).arrayBuffer()));
  py.FS.writeFile('/home/pyodide/a.zip', new Uint8Array(await (await fetch('a.zip')).arrayBuffer())); lap('Dateien');
  await py.runPythonAsync(`import sys; sys.path.insert(0,'/home/pyodide'); import kardio_report as k`); lap('Import');
  const r = await py.runPythonAsync(`import types\nargs = types.SimpleNamespace(lage=None, kontext=None, notiz='', aufstehen_bei=None, out='/tmp/out', zeitzone='Europe/Berlin')\nfn, row, R = k.analyse('/home/pyodide/a.zip', args)\nf"{row['puls']:.3f} {row['rmssd']:.3f}"`); lap('Analyse');
  log('Ergebnis ' + r); log(`gesamt ${((performance.now() - t0) / 1000).toFixed(1)} s`);
} catch (e) { log('FEHLER ' + e.message.slice(0, 800)); }
log('FERTIG');
