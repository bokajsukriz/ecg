package de.ekglogger;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;
import android.Manifest;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.net.Uri;
import android.os.Looper;
import android.util.Base64;
import android.view.WindowManager;
import com.sun.net.httpserver.HttpServer;
import java.io.*;
import java.net.InetSocketAddress;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.json.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowBluetoothGatt;

/** Alle Werte erfunden. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33) // im Abbild von Android 14 fehlt eine Klasse, dort startet keine Activity
public class AppTest {
    static final String KEY = "erfundener-schluessel", TOKEN = "aaa.bbb.ccc";
    HttpServer server; int tokenStatus = 200, dataStatus = 200; String data = "{}"; final List<String> seen = Collections.synchronizedList(new ArrayList<String>());
    volatile String release, away; MainActivity a;

    @Before public void up() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", x -> {
            String path = x.getRequestURI().toString(), auth = x.getRequestHeaders().getFirst("Authorization");
            seen.add(x.getRequestMethod() + " " + path + " " + auth + " " + x.getRequestHeaders().getFirst("User-Agent"));
            if (path.startsWith("/gh/")) { // nachgestelltes GitHub
                if (path.equals("/gh/weg")) { x.getResponseHeaders().set("Location", away); x.sendResponseHeaders(302, -1); x.close(); return; }
                byte[] g = (path.equals("/gh/api") ? String.valueOf(release) : "keine App").getBytes("UTF-8");
                x.sendResponseHeaders(release == null ? 404 : 200, g.length); x.getResponseBody().write(g); x.close(); return;
            }
            boolean login = path.equals(Garmin.TOKEN_PATH);
            int status = login ? tokenStatus : !("Bearer " + TOKEN).equals(auth) ? 401 : dataStatus;
            if (status == 302) x.getResponseHeaders().set("Location", "/weg");
            byte[] b = (login ? TOKEN + "\n" : data).getBytes("UTF-8");
            x.sendResponseHeaders(status, status == 204 ? -1 : b.length);
            if (status != 204) x.getResponseBody().write(b);
            x.close();
        });
        server.start();
        MainActivity.garminBase = "http://127.0.0.1:" + server.getAddress().getPort();
        MainActivity.updateApi = MainActivity.garminBase + "/gh/api";
        Vault.forTest = new javax.crypto.spec.SecretKeySpec(new byte[32], "AES");
        a = Robolectric.buildActivity(MainActivity.class).setup().get();
    }
    @After public void down() { server.stop(0); }
    private static void idle() { shadowOf(Looper.getMainLooper()).idle(); }
    private static void idle(long ms) { shadowOf(Looper.getMainLooper()).idleFor(ms, TimeUnit.MILLISECONDS); }

    private int n;
    private String last() { return String.valueOf(shadowOf(a.web).getLastEvaluatedJavascript()); }
    /** Aufruf wie aus dem Web-Teil → [ok, Wert]; null, wenn noch keine Antwort da ist */
    private JSONArray result(int id) throws Exception {
        String pre = "ekgNative._answer(\"t" + id + "\",", s = last();
        int i = s.indexOf(pre);
        return i < 0 ? null : new JSONArray("[" + s.substring(i + pre.length(), s.length() - 1) + "]");
    }
    private JSONArray call(String m, Object... kv) throws Exception {
        JSONObject o = new JSONObject();
        for (int i = 0; i < kv.length; i += 2) o.put((String) kv[i], kv[i + 1]);
        a.dispatch("t" + ++n, m, o.toString());
        return await(n);
    }
    private JSONArray await(int id) throws Exception { for (int i = 0; i < 400; i++) { idle(); JSONArray r = result(id); if (r != null) return r; Thread.sleep(20); } return null; }

    @Test public void nurEigeneDateienKeinNetz() throws Exception {
        assertEquals("https://personal.connectapi.garmin.com", Garmin.BASE);
        assertTrue(a.web.getSettings().getBlockNetworkLoads());
        assertEquals(MainActivity.HOME, shadowOf(a.web).getLastLoadedUrl());
        for (String p : new String[] {"", "app.js", "native.js", "analysis/hrv.js", "nunito.woff2"}) assertEquals(p, 200, a.serve(Uri.parse(MainActivity.HOME + p)).getStatusCode());
        for (String u : new String[] {MainActivity.HOME + "gibtsnicht.js", MainActivity.HOME + "../AndroidManifest.xml", MainActivity.HOME + "referenz.html", "https://example.org/app.js", "http://" + MainActivity.HOST + "/app.js", "https://x@" + MainActivity.HOST + "/app.js"})
            assertEquals(u, 404, a.serve(Uri.parse(u)).getStatusCode());
        assertEquals("text/javascript", a.serve(Uri.parse(MainActivity.HOME + "app.js")).getMimeType());
        assertEquals("\"a\\u2028\\\"\"", MainActivity.js("a\u2028\""));
    }

    private void giveKey(String k) throws Exception {
        a.dispatch("t" + ++n, "garmin.key", "{}"); idle();
        assertTrue((a.keyDialog.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0);
        a.keyField.setText(k);
        a.keyDialog.getButton(-1).performClick();
    }
    @Test public void garminSchluesselBleibtInAndroid() throws Exception {
        giveKey(" " + KEY + "\n");
        assertTrue(await(n).getBoolean(0));
        assertEquals("", a.keyField.getText().toString());
        assertEquals("POST " + Garmin.TOKEN_PATH + " ApiKey " + KEY + " PAISPace", seen.get(0));
        JSONObject s = call("garmin.status").getJSONObject(1);
        assertTrue(s.getBoolean("key")); assertTrue(s.getLong("since") > 0); assertEquals(2, s.length());
        for (Object v : a.getSharedPreferences("tresor", 0).getAll().values()) { assertFalse(String.valueOf(v).contains(KEY)); assertFalse(String.valueOf(v).contains(TOKEN)); }

        data = "[{\"calendarDate\":\"2026-01-02\",\"values\":{\"overallStressLevel\":25},\"ownerFullName\":\"X\",\"startLatitude\":1.5,\"activityName\":\"Ort\",\"userProfilePK\":9}]";
        JSONArray r = call("garmin.get", "name", "stress", "from", "2026-01-01", "to", "2026-01-28");
        assertEquals("[{\"calendarDate\":\"2026-01-02\",\"values\":{\"overallStressLevel\":25}}]", r.getString(1));
        assertEquals("GET /usersummary-service/stats/stress/daily/2026-01-01/2026-01-28 Bearer " + TOKEN + " PAISPace", seen.get(1));
        assertEquals(2, seen.size()); // derselbe Zugang, keine neue Anmeldung
        data = "{\"stressValuesArray\":[[1767225600000,7]" + String.join("", Collections.nCopies(11, ",[1767225780000,-1]")) + "]}";
        String rep = call("garmin.probe", "day", "2026-01-02").getString(1);
        assertTrue(rep, rep.contains("stressValuesArray: 12 Punkte") && rep.contains("negativ 11"));
        dataStatus = 204;
        r = call("garmin.get", "name", "hrv", "from", "2026-01-01", "to", "2026-01-01");
        assertTrue(r.getBoolean(0)); assertTrue(r.isNull(1));
        dataStatus = 302;
        assertEquals("abgelehnt", call("garmin.get", "name", "hrv", "from", "2026-01-01", "to", "2026-01-01").getJSONObject(1).getString("name"));
        assertFalse(seen.toString().contains("/weg"));
        int k = seen.size();
        for (String[] q : new String[][] {{"profil", "2026-01-01", "2026-01-01"}, {"hrv", "2026-01-01", "2026-01-29"}, {"hrv", "2026-01-02", "2026-01-01"}, {"hrv", "2026-02-30", "2026-02-30"}, {"hrv", "../x", "2026-01-01"}})
            assertEquals("abfrage", call("garmin.get", "name", q[0], "from", q[1], "to", q[2]).getJSONObject(1).getString("name"));
        assertEquals(k, seen.size());
        call("garmin.forget");
        assertFalse(call("garmin.status").getJSONObject(1).getBoolean("key"));
        assertTrue(a.getSharedPreferences("tresor", 0).getAll().isEmpty());
    }
    @Test public void garminMeldetSichNichtInSchleifeAn() throws Exception {
        tokenStatus = 401;
        giveKey(KEY);
        assertEquals("schluessel", await(n).getJSONObject(1).getString("name"));
        assertFalse(call("garmin.status").getJSONObject(1).getBoolean("key")); // abgelehnter Schlüssel wird nicht gespeichert
        tokenStatus = 200;
        giveKey(KEY); assertTrue(await(n).getBoolean(0));
        dataStatus = 401; seen.clear();
        for (int i = 0; i < 3; i++) assertEquals("pause", call("garmin.get", "name", "hrv", "from", "2026-01-01", "to", "2026-01-01").getJSONObject(1).getString("name"));
        assertTrue(seen.toString(), Collections.frequency(seen, "POST " + Garmin.TOKEN_PATH + " ApiKey " + KEY + " PAISPace") <= 2);
    }

    private String release(String tag, String version, String digest) throws Exception {
        String u = MainActivity.garminBase + "/gh/weg";
        return new JSONObject().put("tag_name", tag).put("body", "Neu: Test").put("assets", new JSONArray().put(new JSONObject().put("name", "paispace-" + version + ".apk").put("browser_download_url", u).put("digest", digest))).toString();
    }
    @Test public void updateNurNeueresUndUnversehrtes() throws Exception {
        assertEquals("https://api.github.com/repos/bokajsukriz/ecg/releases/latest", Updater.API);
        Updater real = new Updater(a, Updater.API);
        for (String u : new String[] {"https://github.com/x", "https://api.github.com/x", "https://release-assets.githubusercontent.com/x"}) assertTrue(u, real.allowed(new java.net.URL(u)));
        for (String u : new String[] {"http://github.com/x", "https://github.com.example.org/x", "https://evilgithubusercontent.com/x", "https://github.com:8443/x", "https://x@github.com/x", "https://example.org/github.com"}) assertFalse(u, real.allowed(new java.net.URL(u)));

        release = release("app-99.1.2", "99.1.2", "sha256:00");
        JSONObject o = call("update.check").getJSONObject(1);
        assertEquals("99.1.2", o.getString("version")); assertEquals("Neu: Test", o.getString("notes")); assertEquals(2, o.length());
        assertTrue(seen.toString(), seen.contains("GET /gh/api null PAISPace"));
        for (String[] t : new String[][] {{"app-1.0.0", "1.0.0"}, {"v99.1.2", "99.1.2"}, {"app-99.1.2", "99.1.3"}}) { release = release(t[0], t[1], "sha256:00"); JSONArray r = call("update.check"); assertTrue(t[0], r.getBoolean(0) && r.isNull(1)); }

        release = release("app-99.1.2", "99.1.2", "sha256:00");
        assertEquals("erlaubnis", call("update.install").getJSONObject(1).getString("name"));
        shadowOf(a.getPackageManager()).setCanRequestPackageInstalls(true);
        away = MainActivity.garminBase + "/gh/datei";
        assertEquals("netz", call("update.install").getJSONObject(1).getString("name")); // Prüfsumme falsch
        away = "https://example.org/x";
        assertEquals("abgelehnt", call("update.install").getJSONObject(1).getString("name")); // fremde Adresse
        assertFalse(a.updater.file().exists());
    }

    static UUID id(String s) { return UUID.fromString(s); }
    static final String B = "-0000-1000-8000-00805f9b34fb", P = "-02e7-f387-1cad-8acd2d8df0c8";
    static final String PS = "fb005c80" + P, CP = "fb005c81" + P, HS = "0000180d" + B, HC = "00002a37" + B;
    private JSONObject event(String type) throws Exception { String pre = "ekgNative._event(\"" + type + "\",", s = last(); assertTrue(s, s.contains(pre)); return new JSONObject(s.substring(s.indexOf(pre) + pre.length(), s.length() - 1)); }

    @Test public void gurtWaehlenVerbindenLesenAbbruch() throws Exception {
        a.dispatch("t" + ++n, "bt.choose", "{\"prefix\":\"Polar\"}"); idle();
        String[] asked = shadowOf(a).getLastRequestedPermission().requestedPermissions;
        assertEquals(Manifest.permission.BLUETOOTH_SCAN, asked[0]);
        a.onRequestPermissionsResult(shadowOf(a).getLastRequestedPermission().requestCode, new String[0], new int[0]);
        assertEquals("NotAllowedError", await(n).getJSONObject(1).getString("name"));
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT);
        BluetoothAdapter ad = BluetoothAdapter.getDefaultAdapter(); shadowOf(ad).setEnabled(true);
        a.dispatch("t" + ++n, "bt.choose", "{\"prefix\":\"Polar\"}"); idle();
        BluetoothDevice other = ad.getRemoteDevice("00:11:22:33:44:01"), polar = ad.getRemoteDevice("00:11:22:33:44:02");
        shadowOf(other).setName("Kopfhörer"); shadowOf(polar).setName("Polar H10 TEST"); shadowOf(polar).setType(BluetoothDevice.DEVICE_TYPE_LE);
        ScanCallback cb = shadowOf(ad.getBluetoothLeScanner()).getScanCallbacks().iterator().next();
        for (BluetoothDevice d : new BluetoothDevice[] {other, polar, polar}) cb.onScanResult(1, new ScanResult(d, null, -50, 0));
        idle();
        android.widget.ListView lv = ((android.app.AlertDialog) org.robolectric.shadows.ShadowAlertDialog.getLatestDialog()).getListView();
        assertEquals(1, lv.getAdapter().getCount());
        shadowOf(lv).performItemClick(0); idle();
        assertEquals("{\"id\":\"00:11:22:33:44:02\",\"name\":\"Polar H10 TEST\"}", await(n).getJSONObject(1).toString());
        assertTrue(shadowOf(ad.getBluetoothLeScanner()).getScanCallbacks().isEmpty());
        assertEquals(1, call("bt.devices").getJSONArray(1).length());

        a.dispatch("t" + ++n, "bt.connect", "{\"id\":\"00:11:22:33:44:02\"}"); idle();
        BluetoothGatt g = shadowOf(polar).getBluetoothGatts().get(0);
        ShadowBluetoothGatt sg = shadowOf(g);
        BluetoothGattCallback c = sg.getGattCallback();
        BluetoothGattCharacteristic hr = ch(sg, HS, HC, 16), cp = ch(sg, PS, CP, 8 | 32);
        c.onConnectionStateChange(g, 0, BluetoothProfile.STATE_CONNECTED); idle(); idle(3100);
        assertTrue(result(n).getBoolean(0));
        assertEquals("de.ekglogger.KeepAlive", shadowOf(RuntimeEnvironment.getApplication()).getNextStartedService().getComponent().getClassName());
        assertTrue(call("bt.has", "s", PS, "c", CP).getBoolean(1)); assertFalse(call("bt.has", "s", PS, "c", HC).getBoolean(1));
        assertTrue(call("bt.notify", "s", HS, "c", HC, "on", true).getBoolean(0));
        assertTrue(call("bt.notify", "s", PS, "c", CP, "on", true).getBoolean(0));
        assertTrue(call("bt.write", "s", PS, "c", CP, "v", Base64.encodeToString(new byte[] {2, 0, 0}, Base64.NO_WRAP)).getBoolean(0));
        assertEquals("[2, 0, 0]", Arrays.toString(sg.getLatestWrittenBytes()));
        hr.setValue(new byte[] {0, 60}); c.onCharacteristicChanged(g, hr); idle();
        JSONObject e = event("bt.value"); assertEquals(HC, e.getString("c")); assertEquals("ADw=", e.getString("v"));
        c.onConnectionStateChange(g, 8, BluetoothProfile.STATE_DISCONNECTED); idle();
        event("bt.gone");
        assertEquals("NetworkError", call("bt.write", "s", PS, "c", CP, "v", "AA==").getJSONObject(1).getString("name"));
        a.dispatch("t" + ++n, "bt.connect", "{\"id\":\"00:11:22:33:44:02\"}"); idle(600);
        assertEquals(2, shadowOf(polar).getBluetoothGatts().size());
        call("bt.disconnect"); // Abbruch während des Verbindens
        idle(400);
        assertTrue(shadowOf(shadowOf(polar).getBluetoothGatts().get(1)).isClosed());
    }
    private static BluetoothGattCharacteristic ch(ShadowBluetoothGatt sg, String s, String c, int props) {
        BluetoothGattService v = new BluetoothGattService(id(s), 0);
        BluetoothGattCharacteristic x = new BluetoothGattCharacteristic(id(c), props, 1 | 16);
        x.addDescriptor(new BluetoothGattDescriptor(id("00002902" + B), 1 | 16));
        v.addCharacteristic(x); sg.allowCharacteristicNotification(x); sg.addDiscoverableService(v);
        return x;
    }

    @Test public void dateienTeilenUndFremdeOrdner() throws Exception {
        int h = call("file.open", "kind", "share", "name", "a.zip").getInt(1);
        call("file.write", "h", h, "v", "AQID"); call("file.write", "h", h, "v", "BAU=");
        assertTrue(call("file.close", "h", h).getBoolean(0));
        call("file.share", "names", new JSONArray().put("a.zip"), "title", "T"); idle();
        android.content.Intent i = (android.content.Intent) shadowOf(a).getNextStartedActivity().getParcelableExtra("android.intent.extra.INTENT");
        assertEquals("application/zip", i.getType());
        Uri u = i.getParcelableExtra("android.intent.extra.STREAM");
        try (InputStream in = new FileInputStream(new File(ShareProvider.dir(a), u.getLastPathSegment()))) { assertArrayEquals(new byte[] {1, 2, 3, 4, 5}, in.readAllBytes()); }
        assertEquals("TypeError", call("file.open", "kind", "share", "name", "../x").getJSONObject(1).getString("name"));
        assertEquals("NotAllowedError", call("file.exists", "uri", "content://fremd/tree/x", "name", "a.zip").getJSONObject(1).getString("name"));
        assertFalse(call("file.granted", "uri", "content://fremd/tree/x").getBoolean(1));
        assertEquals("NotSupportedError", call("gibts.nicht").getJSONObject(1).getString("name"));
    }
}
