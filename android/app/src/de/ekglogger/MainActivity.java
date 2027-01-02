package de.ekglogger;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.*;
import android.text.InputType;
import android.util.SparseArray;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/**
 * Hülle um die Web-App (docs/, als Assets eingepackt). Der Web-Teil hat kein Netz: Er bekommt nur die eingepackten Dateien; ins Internet geht
 * allein Garmin.java und Updater.java (neue Versionen). Was Chrome sonst mitbringt (Bluetooth, Ordner, Teilen, Bildschirm anlassen), stellt „EkgNative“ bereit, siehe docs/native.js.
 */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net", HOME = "https://" + HOST + "/"; // von Google für diesen Zweck reserviert
    static volatile boolean shown; // gerade zu sehen (PulseJob)
    static String garminBase = Garmin.BASE, updateBase = Updater.BASE; // nur Tests ändern das

    interface Result { void on(int code, Intent data); }
    interface Job { void run() throws Exception; }
    private interface Granted { void on(boolean ok); }

    WebView web; Signal signal; Strap strap; Files files; Garmin garmin; Updater updater; Belly belly;
    private final ExecutorService disk = Executors.newSingleThreadExecutor(), net = Executors.newSingleThreadExecutor(), upd = Executors.newSingleThreadExecutor(), quick = Executors.newSingleThreadExecutor();
    private final SparseArray<Result> results = new SparseArray<>(); private final SparseArray<Granted> asks = new SparseArray<>();
    private int codes = 100;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(null); // der Web-Teil baut sich selbst wieder auf
        files = new Files(this); signal = new Signal(this);
        garmin = new Garmin(garminBase, new Vault(this));
        updater = new Updater(this, updateBase);
        strap = new Strap(this, new Strap.Events() { public void event(String type, JSONObject data) { send("event(" + JSONObject.quote(type) + "," + js(data) + ")"); } });
        belly = new Belly(this, new Belly.Events() { public void motion(JSONObject data) { send("event(\"motion\"," + js(data) + ")"); } });
        boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debug);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setDatabaseEnabled(true);
        s.setBlockNetworkLoads(true); s.setAllowFileAccess(false); s.setAllowContentAccess(true); // content: für die Dateiauswahl
        s.setGeolocationEnabled(false); s.setMediaPlaybackRequiresUserGesture(false); s.setSupportMultipleWindows(false); s.setTextZoom(100);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        if (Build.VERSION.SDK_INT >= 26) s.setSafeBrowsingEnabled(false); // fragt sonst bei Google nach
        web.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false);
        web.setWebViewClient(client); web.setWebChromeClient(chrome);
        web.addJavascriptInterface(new Object() { @JavascriptInterface public void call(final String id, final String method, final String args) {
            runOnUiThread(new Runnable() { public void run() { dispatch(id, method, args); } });
        } }, "EkgNative");
        web.loadUrl(HOME);
    }

    // ---- Dateien der App ausliefern, sonst nichts
    static String mime(String p) {
        return p.endsWith(".html") ? "text/html" : p.endsWith(".js") ? "text/javascript" : p.endsWith(".css") ? "text/css" : p.endsWith(".svg") ? "image/svg+xml" : p.endsWith(".png") ? "image/png"
            : p.endsWith(".json") ? "application/json" : p.endsWith(".woff2") ? "font/woff2" : "text/plain";
    }
    private static boolean home(Uri u) { return "https".equals(u.getScheme()) && HOST.equals(u.getAuthority()); }
    WebResourceResponse serve(Uri u) {
        if (home(u)) {
            String p = u.getPath() == null || u.getPath().equals("/") ? "/index.html" : u.getPath(), m = mime(p);
            try { if (!p.contains("..")) return new WebResourceResponse(m, m.startsWith("image/png") || m.startsWith("font") ? null : "utf-8", 200, "OK", Collections.singletonMap("Cache-Control", "no-cache"), getAssets().open("www" + p)); }
            catch (IOException e) { /* gibt es nicht */ }
        }
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Collections.<String, String>emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
    private final WebViewClient client = new WebViewClient() {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { String s = r.getUrl().getScheme(); return "blob".equals(s) || "data".equals(s) ? null : serve(r.getUrl()); }
        @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
            if (home(r.getUrl())) return false;
            if ("https".equals(r.getUrl().getScheme()) && r.hasGesture()) try { startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (ActivityNotFoundException e) { /* kein Browser */ }
            return true;
        }
        @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    };
    private final WebChromeClient chrome = new WebChromeClient() {
        @Override public boolean onShowFileChooser(WebView v, final ValueCallback<Uri[]> cb, FileChooserParams p) {
            Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            forResult(i, new Result() { public void on(int code, Intent data) {
                ArrayList<Uri> u = new ArrayList<>();
                if (code == RESULT_OK && data != null) {
                    if (data.getClipData() != null) for (int k = 0; k < data.getClipData().getItemCount(); k++) u.add(data.getClipData().getItemAt(k).getUri());
                    else if (data.getData() != null) u.add(data.getData());
                }
                cb.onReceiveValue(u.isEmpty() ? null : u.toArray(new Uri[0]));
            } });
            return true;
        }
        private boolean ask(String text, final JsResult r, boolean two) {
            if (isFinishing()) { r.cancel(); return true; }
            AlertDialog.Builder b = new AlertDialog.Builder(MainActivity.this).setMessage(text)
                .setPositiveButton("OK", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) { r.confirm(); } })
                .setOnCancelListener(new DialogInterface.OnCancelListener() { public void onCancel(DialogInterface d) { r.cancel(); } });
            if (two) b.setNegativeButton("Abbrechen", new DialogInterface.OnClickListener() { public void onClick(DialogInterface d, int w) { r.cancel(); } });
            b.show();
            return true;
        }
        @Override public boolean onJsAlert(WebView v, String u, String m, JsResult r) { return ask(m, r, false); }
        @Override public boolean onJsConfirm(WebView v, String u, String m, JsResult r) { return ask(m, r, true); }
        @Override public boolean onJsBeforeUnload(WebView v, String u, String m, JsResult r) { return ask("Die laufende Messung würde beendet. Wirklich neu laden?", r, true); }
    };

    // ---- Brücke
    /** JSON als JavaScript: beide Zeilentrenner sind in alten WebViews in Texten nicht erlaubt */
    static String js(Object v) {
        String s = v == null ? "null" : v instanceof String ? JSONObject.quote((String) v) : v.toString();
        return s.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }
    private void send(final String code) { runOnUiThread(new Runnable() { public void run() { if (web != null) web.evaluateJavascript("window.ekgNative&&ekgNative._" + code, null); } }); }
    private Reply reply(final String id) {
        return new Reply() {
            private boolean done;
            private synchronized void once(String c) { if (!done) { done = true; send(c); } }
            public void ok(Object v) { once("answer(" + js(id) + ",true," + js(v) + ")"); }
            public void fail(String name, String m) { try { once("answer(" + js(id) + ",false," + js(new JSONObject().put("name", name).put("message", m == null ? name : m)) + ")"); } catch (JSONException e) { throw new AssertionError(e); } }
        };
    }
    private void run(ExecutorService on, final Reply r, final Job job) {
        on.execute(new Runnable() { public void run() {
            try { job.run(); }
            catch (Files.Problem e) { r.fail(e.name, e.getMessage()); }
            catch (Garmin.Failed e) { r.fail(e.code, e.getMessage()); }
            catch (Updater.Failed e) { r.fail(e.code, e.getMessage()); }
            catch (Exception e) { r.fail("Error", e.getClass().getSimpleName() + (e.getMessage() == null ? "" : ": " + e.getMessage())); }
        } });
    }
    void files(Reply r, Job job) { run(disk, r, job); }

    void dispatch(String id, String method, String args) {
        final Reply r = reply(id);
        final JSONObject a;
        try { a = new JSONObject(args); } catch (JSONException e) { r.fail("TypeError", "Ungültiger Aufruf"); return; }
        try { if (method.startsWith("file.")) disk(method.substring(5), a, r); else if (method.startsWith("garmin.")) garmin(method.substring(7), a, r); else ui(method, a, r); }
        catch (JSONException e) { r.fail("TypeError", "Ungültiger Aufruf"); }
        catch (RuntimeException e) { r.fail("Error", e.getClass().getSimpleName() + ": " + e.getMessage()); }
    }
    private void ui(String m, final JSONObject a, final Reply r) throws JSONException {
        if (m.equals("debug.vault") && (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) { // nur in der Prüf-Fassung: arbeitet der Schlüsselspeicher?
            files(r, new Job() { public void run() throws Exception { Vault v = new Vault(MainActivity.this); v.put("probe", "ü1"); r.ok(v.get("probe")); v.clear(); } }); return;
        }
        if (m.equals("debug.job") && (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) { // nur in der Prüf-Fassung: nimmt Android den Auftrag an? Ohne Garmin-Schlüssel entsteht sonst keiner
            files(r, new Job() { public void run() throws Exception {
                Vault v = new Vault(MainActivity.this); v.put("schluessel", "probe");
                try { PulseJob.set(MainActivity.this, new JSONObject().put("on", true)); r.ok(((android.app.job.JobScheduler) getSystemService(JOB_SCHEDULER_SERVICE)).getPendingJob(PulseJob.ID) != null); }
                finally { PulseJob.forget(MainActivity.this); v.clear(); }
            } }); return;
        }
        if (m.equals("debug.update") && (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) { // nur in der Prüf-Fassung: hingelegte Datei statt GitHub
            run(upd, r, new Job() { public void run() throws Exception { updater.permitted(); updater.install(r, a.optBoolean("ask")); } }); return;
        }
        switch (m) {
            case "update.check": run(upd, r, new Job() { public void run() throws Exception { r.ok(updater.check()); } }); return;
            case "update.install": run(upd, r, new Job() { public void run() throws Exception { updater.permitted(); updater.download(); updater.install(r, false); } }); return;
            case "hello": // Seite neu geladen: nichts Altes weiterlaufen lassen
                signal.cancel(); belly.stop();
                strap.disconnect(); screen(false); full(false); files(r, new Job() { public void run() { files.reset(); r.ok(null); } }); return;
            case "bt.devices": r.ok(strap.devices()); return;
            case "bt.choose": bluetooth(r, new Runnable() { public void run() { strap.choose(a.optString("prefix"), r); } }); return;
            case "bt.connect": { final String id = a.getString("id"); bluetooth(r, new Runnable() { public void run() { strap.connect(id, r); } }); return; }
            case "bt.disconnect": strap.disconnect(); r.ok(null); return;
            case "bt.has": r.ok(strap.has(a.getString("s"), a.isNull("c") ? null : a.getString("c"))); return;
            case "bt.read": strap.read(a.getString("s"), a.getString("c"), r); return;
            case "bt.write": strap.write(a.getString("s"), a.getString("c"), a.getString("v"), r); return;
            case "bt.notify": strap.notify(a.getString("s"), a.getString("c"), a.getBoolean("on"), r); return;
            case "usage.status": r.ok(new Usage(this).status()); return;
            case "usage.open": new Usage(this).open(a.optBoolean("info")); r.ok(null); return;
            case "usage.get": files(r, new Job() { public void run() throws Exception {
                Usage u = new Usage(MainActivity.this);
                if (!Usage.SUPPORTED || !u.granted()) { r.fail("NotAllowedError", "Der Nutzungsdatenzugriff ist nicht erlaubt."); return; }
                r.ok(u.get(a.getLong("from")));
            } }); return;
            case "signal.set": signal.set(a.getJSONArray("list")); r.ok(null); return; // [{ ms, text }]
            case "pause.status": r.ok(Pause.status(this)); return;
            case "pause.ask":
                if (Build.VERSION.SDK_INT < 33 || has(Manifest.permission.POST_NOTIFICATIONS)) { r.ok(Pause.status(this)); return; }
                asks.put(++codes, new Granted() { public void on(boolean ok) { try { r.ok(Pause.status(MainActivity.this)); } catch (JSONException e) { throw new AssertionError(e); } } });
                requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, codes); return;
            case "pause.open": startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName())); r.ok(null); return;
            case "pause.over": startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.fromParts("package", getPackageName(), null))); r.ok(null); return;
            case "pause.set": files(r, new Job() { public void run() throws Exception { Pause.set(MainActivity.this, a); r.ok(null); } }); return; // { on, min, skip, quiet, talks }
            case "calls.talks": files(r, new Job() { public void run() throws Exception { r.ok(new JSONObject().put("alone", Pause.TALKS_ALONE).put("list", Pause.talks(MainActivity.this))); } }); return;
            case "calls.forget": files(r, new Job() { public void run() { Pause.forgetTalks(MainActivity.this); r.ok(null); } }); return;
            case "calls.status": r.ok(has(Calls.PERMISSION)); return;
            case "calls.ask":
                if (has(Calls.PERMISSION)) { r.ok(true); return; }
                asks.put(++codes, new Granted() { public void on(boolean ok) { r.ok(has(Calls.PERMISSION)); } });
                requestPermissions(new String[] {Calls.PERMISSION}, codes); return;
            case "calls.get": files(r, new Job() { public void run() throws Exception {
                if (!has(Calls.PERMISSION)) { r.fail("NotAllowedError", "Die Anrufliste ist nicht freigegeben."); return; }
                r.ok(Calls.get(MainActivity.this, a.getLong("min")));
            } }); return;
            case "motion.start": r.ok(belly.start()); return; // dann laufend Ereignis „motion“ { t, v: [ms, x, y, z, …] } in mm/s²
            case "motion.stop": belly.stop(); r.ok(null); return;
            case "screen": screen(a.getBoolean("on")); r.ok(null); return;
            case "full": full(a.getBoolean("on")); r.ok(null); return;
            case "bar": bar(a.getString("color")); r.ok(null); return;
            case "copy": ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("PAISPace", a.getString("text"))); r.ok(null); return;
            case "dir.pick": files.pick(a.isNull("start") ? null : a.getString("start"), r); return;
            default: r.fail("NotSupportedError", "Unbekannter Aufruf " + m);
        }
    }
    private void disk(final String m, final JSONObject a, final Reply r) {
        files(r, new Job() { public void run() throws Exception {
            switch (m) {
                case "open": r.ok(files.open(a)); return;
                case "write": files.write(a.getInt("h"), a.getString("v")); r.ok(null); return;
                case "close": files.close(a.getInt("h"), r); return;
                case "abort": files.abort(a.getInt("h")); r.ok(null); return;
                case "granted": r.ok(files.granted(a.getString("uri"))); return;
                case "exists": r.ok(files.exists(a.getString("uri"), a.getString("name"))); return;
                case "info": r.ok(files.info(a.getString("uri"), a.getString("name"))); return;
                case "remove": files.remove(a.getString("uri"), a.getString("name")); r.ok(null); return;
                case "read": r.ok(files.read(a.getString("uri"), a.getString("name"))); return;
                case "next": r.ok(files.next(a.getInt("h"))); return;
                case "share": files.share(a.optJSONArray("names"), a.isNull("title") ? null : a.getString("title"), a.isNull("text") ? null : a.getString("text")); r.ok(null); return;
                default: r.fail("NotSupportedError", "Unbekannter Aufruf " + m);
            }
        } });
    }
    private void garmin(final String m, final JSONObject a, final Reply r) {
        if (m.equals("key")) { askKey(r); return; }
        run(m.equals("status") || m.startsWith("auto.") ? quick : net, r, new Job() { public void run() throws Exception {
            switch (m) {
                case "status": r.ok(garmin.status()); return;
                case "forget": PulseJob.forget(MainActivity.this); garmin.forget(); r.ok(null); return;
                case "auto.set": PulseJob.set(MainActivity.this, a); r.ok(null); return;
                case "auto.found": r.ok(PulseJob.found(MainActivity.this)); return;
                case "auto.got": PulseJob.got(MainActivity.this, a.getLong("rev")); r.ok(null); return;
                case "auto.drop": PulseJob.drop(MainActivity.this); r.ok(null); return;
                case "probe": r.ok(garmin.probe(a.getString("day"))); return;
                case "get": r.ok(garmin.get(a.getString("name"), a.getString("from"), a.getString("to"))); return; // JSON als Text
                default: r.fail("NotSupportedError", "Unbekannter Aufruf " + m);
            }
        } });
    }
    /** Eigener Android-Dialog: Der Schlüssel kommt nie in den Web-Teil. Keine Bildschirmfotos, keine Vorschläge der Tastatur, kein Autofill. */
    AlertDialog keyDialog; EditText keyField;
    private void askKey(final Reply r) {
        final EditText f = keyField = new EditText(this);
        f.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        f.setHint("Garmin-Schlüssel"); f.setImeOptions(0x01000000 /* IME_FLAG_NO_PERSONALIZED_LEARNING */); f.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO); f.setSaveEnabled(false);
        FrameLayout box = new FrameLayout(this);
        int pad = Math.round(20 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0); box.addView(f);
        final boolean[] sent = {false};
        AlertDialog d = keyDialog = new AlertDialog.Builder(this).setTitle("Garmin-Schlüssel eingeben").setView(box)
            .setMessage("Er wird verschlüsselt auf diesem Handy gespeichert und nur an Garmin geschickt.")
            .setNegativeButton("Abbrechen", null)
            .setPositiveButton("Speichern", new DialogInterface.OnClickListener() { public void onClick(DialogInterface x, int w) {
                sent[0] = true;
                final String k = f.getText().toString();
                f.setText("");
                run(net, r, new Job() { public void run() throws Exception { garmin.setKey(k); r.ok(null); } });
            } }).create();
        d.setOnDismissListener(new DialogInterface.OnDismissListener() { public void onDismiss(DialogInterface x) { f.setText(""); if (!sent[0]) r.fail("AbortError", "Abgebrochen"); } });
        d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        d.show();
    }

    // ---- Bildschirm
    private void screen(boolean on) { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }
    /** Status- und Navigationsleiste ausblenden (abgedunkelte Atemübung); Wischen vom Rand zeigt sie kurz */
    private void full(boolean on) {
        int m = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
        View v = getWindow().getDecorView(); int f = v.getSystemUiVisibility();
        v.setSystemUiVisibility(on ? f | m : f & ~m);
    }
    private void bar(String color) {
        int c;
        try { c = Color.parseColor(color); } catch (RuntimeException e) { return; }
        getWindow().setStatusBarColor(c);
        boolean light = Color.luminance(c) > 0.4;
        View v = getWindow().getDecorView();
        int f = v.getSystemUiVisibility();
        v.setSystemUiVisibility(light ? f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
    }
    @Override public void onConfigurationChanged(Configuration c) { super.onConfigurationChanged(c); setTheme(getApplicationInfo().theme); }

    // ---- Rechte und Ergebnisse anderer Bildschirme
    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
    private void bluetooth(final Reply r, final Runnable then) {
        final List<String> need = new ArrayList<>();
        if (Build.VERSION.SDK_INT >= 31) { need.add(Manifest.permission.BLUETOOTH_SCAN); need.add(Manifest.permission.BLUETOOTH_CONNECT); } else need.add(Manifest.permission.ACCESS_FINE_LOCATION);
        final Granted go = new Granted() { public void on(boolean ok) {
            for (String p : need) if (!has(p)) { r.fail("NotAllowedError", "Erlaubnis für Geräte in der Nähe fehlt"); return; }
            android.bluetooth.BluetoothAdapter ad = android.bluetooth.BluetoothAdapter.getDefaultAdapter();
            if (ad == null) { r.fail("NetworkError", "Dieses Gerät hat kein Bluetooth"); return; }
            if (ad.isEnabled()) { then.run(); return; }
            forResult(new Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_ENABLE), new Result() { public void on(int code, Intent d) { if (code == RESULT_OK) then.run(); else r.fail("NetworkError", "Bluetooth ist ausgeschaltet"); } });
        } };
        boolean all = true;
        for (String p : need) all &= has(p);
        if (all) { go.on(true); return; }
        ArrayList<String> ask = new ArrayList<>(need);
        if (Build.VERSION.SDK_INT >= 33) ask.add(Manifest.permission.POST_NOTIFICATIONS); // für den Dauerhinweis; geht auch ohne
        asks.put(++codes, go);
        requestPermissions(ask.toArray(new String[0]), codes);
    }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] g) { Granted a = asks.get(code); asks.remove(code); if (a != null) a.on(true); }
    void forResult(Intent i, Result r) { forResult(i, r, 0); }
    void forResult(final Intent i, final Result r, final int plus) {
        runOnUiThread(new Runnable() { public void run() {
            int code = ++codes + plus;
            results.put(code, r);
            try { startActivityForResult(i, code); } catch (RuntimeException e) { results.remove(code); r.on(RESULT_CANCELED, null); }
        } });
    }
    @Override protected void onActivityResult(int code, int result, Intent data) { Result r = results.get(code); results.remove(code);
        if (r != null) r.on(result, result == RESULT_OK ? data : null);
        else if (code >= Files.SAVE && result == RESULT_OK && data != null && data.getData() != null) { // Android hat die App beendet, während „Speichern unter“ offen war: leere Datei nicht als Backup liegen lassen
            final Uri u = data.getData();
            disk.execute(new Runnable() { public void run() { files.dropEmpty(u); } });
            Toast.makeText(this, "Nicht gespeichert, weil die App neu starten musste. Bitte noch einmal speichern.", Toast.LENGTH_LONG).show();
        }
    }

    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
    @Override protected void onStart() { super.onStart(); shown = true; }
    @Override protected void onStop() { shown = false; super.onStop(); }
    @Override protected void onDestroy() {
        belly.stop(); strap.destroy(); signal.cancel(); disk.shutdown(); net.shutdown(); upd.shutdown(); quick.shutdown();
        WebView w = web; web = null;
        w.destroy();
        super.onDestroy();
    }
}
