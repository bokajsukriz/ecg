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
    volatile String release; volatile int apkStatus = 200; MainActivity a;

    @Before public void up() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", x -> {
            String path = x.getRequestURI().toString(), auth = x.getRequestHeaders().getFirst("Authorization");
            seen.add(x.getRequestMethod() + " " + path + " " + auth + " " + x.getRequestHeaders().getFirst("User-Agent"));
            if (path.startsWith("/apk/")) { // nachgestelltes GitHub Pages
                boolean json = path.endsWith("/paispace.json");
                if (!json && apkStatus == 302) x.getResponseHeaders().set("Location", "/apk/weg");
                byte[] g = (json ? String.valueOf(release) : "keine App").getBytes("UTF-8");
                x.sendResponseHeaders(json ? release == null ? 404 : 200 : apkStatus, g.length); x.getResponseBody().write(g); x.close(); return;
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
        MainActivity.updateBase = MainActivity.garminBase + "/apk/";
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
    private android.app.job.JobInfo job() { return ((android.app.job.JobScheduler) a.getSystemService("jobscheduler")).getPendingJob(PulseJob.ID); }
    private static long at(int day, int h, int m) { Calendar c = Calendar.getInstance(); c.add(Calendar.DATE, day); c.set(Calendar.HOUR_OF_DAY, h); c.set(Calendar.MINUTE, m); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0); return c.getTimeInMillis(); }
    private void run(long now) throws Exception { PulseJob.work(a, new Garmin(MainActivity.garminBase, new Vault(a)), now); }
    private void hour() throws Exception { run(at(0, 12, 0)); }
    private JSONArray order(boolean on, String day, int used, int most) throws Exception { return call("garmin.auto.set", "on", on, "day", day, "used", used, "most", most); }
    @Test public void pulsImHintergrund() throws Exception {
        String day = new java.text.SimpleDateFormat("yyyy-MM-dd").format(new Date()), path = "GET /wellness-service/wellness/dailyHeartRate?date=" + day + " Bearer " + TOKEN + " PAISPace";
        assertTrue(Arrays.asList(a.getPackageManager().getPackageInfo(a.getPackageName(), android.content.pm.PackageManager.GET_PERMISSIONS).requestedPermissions).contains(Manifest.permission.ACCESS_NETWORK_STATE)); // ab Android 14 Pflicht, Robolectric prüft es nicht
        order(true, day, 0, 100); assertNull(job()); // ohne Schlüssel kein Auftrag
        giveKey(KEY); assertTrue(await(n).getBoolean(0));
        order(true, day, 97, 100);
        assertEquals(1800000, job().getIntervalMillis()); assertTrue(job().isPersisted()); assertTrue(job().isRequireBatteryNotLow()); assertEquals(android.app.job.JobInfo.NETWORK_TYPE_ANY, job().getNetworkType());
        assertTrue(call("garmin.auto.found").isNull(1)); seen.clear();
        data = "{\"userProfilePK\":9,\"heartRateValues\":[[1,60]]}"; hour();
        JSONObject f = call("garmin.auto.found").getJSONObject(1);
        assertEquals("{\"heartRateValues\":[[1,60]]}", f.getString("json")); assertEquals(1, f.getInt("n")); assertEquals(day, f.getString("day")); assertEquals(Collections.singletonList(path), seen);
        hour(); call("garmin.auto.got", "rev", f.getLong("rev")); assertEquals(2, call("garmin.auto.found").getJSONObject(1).getInt("n")); // inzwischen kam Neues dazu: bleibt
        hour(); hour(); assertEquals(3, seen.size()); // 97 + 3: Tageslimit
        call("garmin.auto.got", "rev", call("garmin.auto.found").getJSONObject(1).getLong("rev")); assertTrue(call("garmin.auto.found").isNull(1));

        order(true, "2026-01-01", 100, 100); dataStatus = 429; seen.clear(); hour(); hour(); // gestriger Verbrauch zählt nicht, nach der Sperre ist Ruhe
        assertEquals(1, seen.size()); assertTrue(call("garmin.auto.found").getJSONObject(1).getBoolean("blocked"));
        call("garmin.auto.drop"); order(true, day, 0, 100); dataStatus = 401; seen.clear(); hour(); int k = seen.size(); hour(); hour();
        assertEquals(k, seen.size()); // Anmeldung gescheitert: erst nach dem nächsten Öffnen wieder
        dataStatus = 200; order(true, day, 0, 100); hour(); assertEquals(k + 1, seen.size());

        order(false, day, 0, 100); assertNull(job()); hour(); assertEquals(k + 1, seen.size());
        order(true, day, 0, 100); assertNotNull(job()); call("garmin.forget");
        assertNull(job()); assertTrue(call("garmin.auto.found").isNull(1)); hour(); assertEquals(k + 1, seen.size());
    }
    @Test public void pulsNachtsSeltener() throws Exception {
        giveKey(KEY); assertTrue(await(n).getBoolean(0)); order(true, "2026-01-01", 0, 100); seen.clear();
        for (int i = 0; i < 48; i++) { if (i == 24) order(true, "2026-01-01", 0, 100); run(at(i < 24 ? 0 : 1, 12 + i / 2 - (i < 24 ? 0 : 24), i % 2 * 30)); } // ein ganzer Tag ab 12 Uhr; das Öffnen dazwischen setzt den Abstand nicht zurück
        assertEquals(22 + 5 + 6, seen.size()); // 12:00–22:30; nachts 0:30, 2:30, 4:30, 6:30, 8:30; 9:00–11:30
    }
    @Test public void pulsImHintergrundNurOhneOffeneApp() {
        PulseJob j = Robolectric.buildService(PulseJob.class).create().get();
        assertTrue(MainActivity.shown); assertFalse(j.onStartJob(null));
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

    private static String release(String version, String sha) throws Exception { return new JSONObject().put("version", version).put("notes", "Neu: Test").put("sha256", sha).toString(); }
    @Test public void updateNurNeueresUndUnversehrtes() throws Exception {
        assertEquals("https://bokajsukriz.github.io/ecg/apk/", Updater.BASE);
        Updater real = new Updater(a, Updater.BASE);
        assertTrue(real.allowed(new java.net.URL(Updater.BASE + "paispace.json")));
        for (String u : new String[] {"http://bokajsukriz.github.io/ecg/apk/x", "https://bokajsukriz.github.io.example.org/ecg/apk/x", "https://bokajsukriz.github.io:8443/ecg/apk/x", "https://x@bokajsukriz.github.io/ecg/apk/x", "https://bokajsukriz.github.io/x", "https://example.org/ecg/apk/x"})
            assertFalse(u, real.allowed(new java.net.URL(u)));

        assertTrue(call("update.check").isNull(1)); // noch nichts bereitgestellt
        release = release("99.1.2", "00");
        JSONObject o = call("update.check").getJSONObject(1);
        assertEquals("99.1.2", o.getString("version")); assertEquals("Neu: Test", o.getString("notes")); assertEquals(2, o.length());
        assertTrue(seen.toString(), seen.contains("GET /apk/paispace.json null PAISPace"));
        for (String v : new String[] {"1.0.0", "99.1", "../99.1.2", ""}) { release = release(v, "00"); JSONArray r = call("update.check"); assertTrue(v, r.getBoolean(0) && r.isNull(1)); }

        release = release("99.1.2", "00");
        assertEquals("erlaubnis", call("update.install").getJSONObject(1).getString("name"));
        shadowOf(a.getPackageManager()).setCanRequestPackageInstalls(true);
        assertEquals("netz", call("update.install").getJSONObject(1).getString("name")); // Prüfsumme falsch
        assertTrue(seen.toString(), seen.contains("GET /apk/paispace-99.1.2.apk null PAISPace"));
        apkStatus = 302;
        assertEquals("netz", call("update.install").getJSONObject(1).getString("name"));
        assertFalse(seen.toString().contains("/apk/weg")); assertFalse(a.updater.file().exists());
    }

    static UUID id(String s) { return UUID.fromString(s); }
    static final String B = "-0000-1000-8000-00805f9b34fb", P = "-02e7-f387-1cad-8acd2d8df0c8";
    static final String PS = "fb005c80" + P, CP = "fb005c81" + P, HS = "0000180d" + B, HC = "00002a37" + B;
    private JSONObject event(String type) throws Exception { String pre = "ekgNative._event(\"" + type + "\",", s = last(); assertTrue(s, s.contains(pre)); return new JSONObject(s.substring(s.indexOf(pre) + pre.length(), s.length() - 1)); }

    private static void event(long t, int type, String pkg) { shadowOf((android.app.usage.UsageStatsManager) org.robolectric.RuntimeEnvironment.getApplication().getSystemService("usagestats")).addEvent(pkg, t, type); }
    @Test public void bildschirmzeitJeApp() throws Exception {
        android.app.AppOpsManager ops = (android.app.AppOpsManager) a.getSystemService("appops");
        shadowOf(ops).setMode("android:get_usage_stats", android.os.Process.myUid(), a.getPackageName(), android.app.AppOpsManager.MODE_IGNORED);
        assertFalse(call("usage.status").getJSONObject(1).getBoolean("granted"));
        assertFalse(call("usage.get", "from", 0).getBoolean(0));
        call("usage.open", "info", false);
        assertEquals("android.settings.USAGE_ACCESS_SETTINGS", shadowOf(a).getNextStartedActivity().getAction());
        call("usage.open", "info", true);
        assertEquals("android.settings.APPLICATION_DETAILS_SETTINGS", shadowOf(a).getNextStartedActivity().getAction());

        shadowOf(ops).setMode("android:get_usage_stats", android.os.Process.myUid(), a.getPackageName(), android.app.AppOpsManager.MODE_ALLOWED);
        assertTrue(call("usage.status").getJSONObject(1).getBoolean("granted"));
        long t = System.currentTimeMillis() - 3600000; String me = a.getPackageName(), other = "org.example.lesen";
        event(t, 17, "android"); event(t + 1000, 15, "android"); // an, noch gesperrt
        event(t + 5000, 18, "android"); event(t + 6000, 1, other); // entsperrt
        event(t + 60000, 2, other); event(t + 60000, 1, me);
        event(t + 90000, 2, me); event(t + 90100, 1, other);
        event(t + 100000, 16, "android"); event(t + 100100, 17, "android");
        event(t + 200000, 15, "android"); event(t + 201000, 18, "android"); event(t + 230000, 1, other); event(t + 900000, 27, "android"); // Absturz: letztes Lebenszeichen gilt
        JSONObject r = call("usage.get", "from", t - 1000).getJSONObject(1);
        assertEquals(t, r.getLong("first"));
        String m = ",\"" + me + "\"],[", o = ",\"" + other + "\"]";
        assertEquals("[[" + (t + 5000) + "," + (t + 6000) + ",\"\"],[" + (t + 6000) + "," + (t + 60000) + o + ",[" + (t + 60000) + "," + (t + 90100) + m + (t + 90100) + "," + (t + 100000) + o + ",[" + (t + 201000) + "," + (t + 230000) + o + "]", r.getJSONArray("on").toString());
        assertEquals("PAISPace", r.getJSONObject("apps").getString(me)); assertEquals(other, r.getJSONObject("apps").getString(other)); // nicht installiert: Kennung
    }

    @Test public void bildschirmzeitNachNeustart() throws Exception {
        shadowOf((android.app.AppOpsManager) a.getSystemService("appops")).setMode("android:get_usage_stats", android.os.Process.myUid(), a.getPackageName(), android.app.AppOpsManager.MODE_ALLOWED);
        long t = System.currentTimeMillis() - 3600000; String x = "org.example.lesen", y = "org.example.video";
        event(t, 15, "android"); event(t + 1, 1, x); event(t + 50000, 1, x); // stürzt ab; Android meldet „an“ vor „hochgefahren“
        event(t + 300000, 15, "android"); event(t + 301000, 1, y); event(t + 302000, 27, "android"); event(t + 400000, 26, "android");
        event(t + 500000, 15, "android"); event(t + 501000, 27, "android"); event(t + 600000, 16, "android"); // geordnet neu gestartet
        event(t + 700000, 27, "android"); event(t + 700010, 15, "android"); event(t + 700020, 1, x); event(t + 700030, 26, "android"); event(t + 720000, 1, y); // andere Folge
        event(t + 730000, 26, "android"); event(t + 900000, 27, "android"); // kurz nach dem Einschalten heruntergefahren
        JSONArray on = call("usage.get", "from", t - 1000).getJSONObject(1).getJSONArray("on"); StringBuilder s = new StringBuilder();
        for (int i = 0; i < on.length(); i++) s.append(on.getJSONArray(i).getLong(0) - t).append('-').append(on.getJSONArray(i).getLong(1) - t).append(on.getJSONArray(i).getString(2).equals(y) ? "y " : " ");
        assertEquals("0-1 1-50000 300000-301000 301000-400000y 500000-600000y 700010-700020y 700020-720000 720000-730000y ", s.toString());
    }
    private static long[] phase(String on, long now, long[]... talks) throws Exception { return Pause.phase(new JSONArray(on), Arrays.asList(talks), now, new Pause.Skip() { public boolean is(String p) { return p.equals("aus"); } }); }
    @Test public void phaseWieInDerBildschirmzeit() throws Exception {
        long m = 60000;
        assertArrayEquals(new long[] {1, 9 * m, 1}, phase("[[1," + (4 * m + 1) + ",\"a\"],[" + (8 * m) + "," + 13 * m + ",\"b\"]]", 13 * m)); // kurze Unterbrechung zählt nicht mit, beendet aber nichts
        assertArrayEquals(new long[] {9 * m, 2 * m, 1}, phase("[[0," + 4 * m + ",\"a\"],[" + 9 * m + "," + 11 * m + ",\"a\"]]", 11 * m)); // 5 min Pause
        assertArrayEquals(new long[] {1, 4 * m, 0}, phase("[[1," + (4 * m + 1) + ",\"a\"],[" + (4 * m + 1) + "," + 8 * m + ",\"aus\"]]", 8 * m)); // jetzt in einer ausgenommenen App
        assertArrayEquals(new long[3], phase("[[1," + 4 * m + ",\"a\"],[" + 4 * m + "," + 9 * m + ",\"aus\"]]", 9 * m));
        assertArrayEquals(new long[] {9 * m, 3 * m, 1}, phase("[[1," + 12 * m + ",\"a\"]]", 12 * m, new long[] {2 * m, 9 * m})); // Gespräch wirkt wie eine Pause
        assertArrayEquals(new long[] {1, 11 * m - 1, 1}, phase("[[1," + 12 * m + ",\"a\"]]", 12 * m, new long[] {2 * m, 3 * m}));
    }
    private static android.app.Notification warning() { return shadowOf((android.app.NotificationManager) RuntimeEnvironment.getApplication().getSystemService("notification")).getNotification(3); }
    private static String title() { return warning() == null ? null : String.valueOf(warning().extras.get("android.title")); }
    /** Uhr läuft mit dem nachgestellten Android */
    static long clock() { return 1767225600000L + android.os.SystemClock.uptimeMillis(); }
    public static class Clocked extends Pause { @Override long now() { return clock(); } }
    @Test public void warnungNachLangerHandyzeit() throws Exception {
        android.app.Application app = RuntimeEnvironment.getApplication(); android.media.AudioManager audio = (android.media.AudioManager) app.getSystemService("audio");
        shadowOf((android.app.AppOpsManager) app.getSystemService("appops")).setMode("android:get_usage_stats", android.os.Process.myUid(), app.getPackageName(), android.app.AppOpsManager.MODE_ALLOWED);
        assertTrue(call("pause.set", "on", true, "min", 10, "skip", new JSONObject().put("org.example.ruhe", true)).getBoolean(0));
        assertEquals(Pause.class.getName(), shadowOf(app).getNextStartedService().getComponent().getClassName());
        new Pause.Again().onReceive(app, new android.content.Intent("android.intent.action.BOOT_COMPLETED"));
        assertEquals(Pause.class.getName(), shadowOf(app).getNextStartedService().getComponent().getClassName());
        long t = clock();
        event(t, 15, "android"); event(t, 18, "android"); event(t, 1, "org.example.video");
        android.app.Service s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1).get();
        assertEquals("Warnt nach 10 Minuten am Stück.", String.valueOf(shadowOf(s).getLastForegroundNotification().extras.get("android.text")));
        idle(9 * 60000); assertNull(warning());
        idle(61000); assertEquals("10 Minuten am Handy", title());
        idle(9 * 60000 + 30000); assertEquals("10 Minuten am Handy", title());
        idle(30000); assertEquals("20 Minuten am Handy", title());
        // ausgenommene App ab 5 min: neue Zählung, Hinweis verschwindet
        event(clock(), 1, "org.example.ruhe"); idle(16 * 60000); assertNull(warning());
        // Gespräch zählt nicht, danach geht es von vorn los
        event(clock(), 1, "org.example.video"); audio.setMode(android.media.AudioManager.MODE_IN_COMMUNICATION); idle(25 * 60000); assertNull(warning());
        audio.setMode(android.media.AudioManager.MODE_NORMAL); idle(9 * 60000); assertNull(warning()); idle(2 * 60000); assertEquals("10 Minuten am Handy", title());
        // Bildschirm aus: es wird nichts mehr nachgesehen
        long off = clock(); event(off, 16, "android"); shadowOf((android.os.PowerManager) app.getSystemService("power")).setIsInteractive(false); app.sendBroadcast(new android.content.Intent("android.intent.action.SCREEN_OFF")); idle();
        assertTrue(shadowOf(Looper.getMainLooper()).getNextScheduledTaskTime().isZero());
        idle(6 * 60000); event(clock(), 15, "android"); shadowOf((android.os.PowerManager) app.getSystemService("power")).setIsInteractive(true); app.sendBroadcast(new android.content.Intent("android.intent.action.SCREEN_ON")); idle(1000); assertNull(warning());
        assertTrue(call("pause.set", "on", false, "min", 10).getBoolean(0));
        assertEquals(Pause.class.getName(), shadowOf(app).getNextStoppedService().getComponent().getClassName());
        new Pause.Again().onReceive(app, new android.content.Intent("android.intent.action.BOOT_COMPLETED")); assertNull(shadowOf(app).getNextStartedService());
    }
    private static PauseView full() { for (android.view.View v : ((org.robolectric.shadows.ShadowWindowManagerImpl) org.robolectric.shadow.api.Shadow.extract(RuntimeEnvironment.getApplication().getSystemService("window"))).getViews()) if (v instanceof PauseView) return (PauseView) v; return null; }
    @Test public void warnungUeberDenGanzenBildschirm() throws Exception {
        android.app.Application app = RuntimeEnvironment.getApplication(); android.media.AudioManager audio = (android.media.AudioManager) app.getSystemService("audio"); String video = "org.example.video";
        shadowOf((android.app.AppOpsManager) app.getSystemService("appops")).setMode("android:get_usage_stats", android.os.Process.myUid(), app.getPackageName(), android.app.AppOpsManager.MODE_ALLOWED);
        org.robolectric.shadows.ShadowSettings.setCanDrawOverlays(true);
        call("pause.set", "on", true, "min", 10);
        event(clock(), 15, "android"); event(clock(), 1, video);
        android.app.Service s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1).get();
        idle(9 * 60000); assertNull(full());
        idle(62000); PauseView v = full(); assertNotNull(v); assertNull(warning()); // kein zweiter Hinweis daneben
        assertEquals("10 Minuten am Handy", v.title.getText().toString()); assertEquals(2038, ((WindowManager.LayoutParams) v.getLayoutParams()).type);
        assertTrue(v.dispatchKeyEvent(new android.view.KeyEvent(0, 4))); idle(1000); assertNotNull(full()); // „Zurück“
        audio.setMode(android.media.AudioManager.MODE_RINGTONE); idle(1500); assertNull(full()); // es klingelt
        audio.setMode(android.media.AudioManager.MODE_NORMAL); idle(61000); assertNotNull(full());
        event(clock(), 1, "com.android.dialer"); idle(1500); assertNull(full()); // Notruf
        event(clock(), 1, video); idle(1500); v = full(); assertNotNull(v);
        event(clock(), 17, "android"); idle(1500); assertNull(full()); event(clock(), 18, "android"); idle(1500); v = full(); // gesperrt
        idle(2000); v.ok.performClick(); assertNull(full()); idle(5 * 60000); assertNull(full());
        idle(5 * 60000); assertEquals("20 Minuten am Handy", full().title.getText().toString());
        event(clock(), 1, app.getPackageName()); idle(1500); assertNull(full()); idle(5 * 60000); event(clock(), 1, video); idle(3000); assertNull(full()); // Pause gemacht: erledigt
        idle(10 * 60000); assertNotNull(full());
        call("pause.set", "on", true, "min", 10, "quiet", clock() + 20 * 60000); s.onStartCommand(null, 0, 2); assertNull(full()); // Handy-Vergleich
        idle(19 * 60000); assertNull(full()); idle(70000); assertNotNull(full());
        org.robolectric.shadows.ShadowSettings.setCanDrawOverlays(false);
    }
    private void nutzung(android.app.Application app) { shadowOf((android.app.AppOpsManager) app.getSystemService("appops")).setMode("android:get_usage_stats", android.os.Process.myUid(), app.getPackageName(), android.app.AppOpsManager.MODE_ALLOWED); }
    @Test public void ersterTippAufVerstandenGenuegt() throws Exception {
        android.app.Application app = RuntimeEnvironment.getApplication(); nutzung(app); org.robolectric.shadows.ShadowSettings.setCanDrawOverlays(true);
        call("pause.set", "on", true, "min", 10); event(clock(), 15, "android"); event(clock(), 1, "org.example.video");
        org.robolectric.android.controller.ServiceController<Clocked> s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1);
        idle(10 * 60000 - 1000); assertNull(full()); for (int i = 0; i < 30 && full() == null; i++) idle(100);
        final int[] done = {0}; PauseView x = new PauseView(new android.view.ContextThemeWrapper(app, app.getApplicationInfo().theme), android.os.SystemClock.uptimeMillis() + PauseView.HOLD, new Runnable() { public void run() { done[0]++; } });
        x.ok.performClick(); assertEquals(0, done[0]); idle(PauseView.HOLD); x.ok.performClick(); assertEquals(1, done[0]); // versehentlich beim Schreiben
        PauseView v = full(); long ready = v.ready;
        event(clock(), 16, "android"); app.sendBroadcast(new android.content.Intent("android.intent.action.SCREEN_OFF")); idle(600); assertNull(full());
        event(clock(), 15, "android"); app.sendBroadcast(new android.content.Intent("android.intent.action.SCREEN_ON")); idle(1100); v = full(); assertEquals(ready, v.ready);
        v.ok.performClick(); assertNull(full()); // wieder eingeblendet: keine neue Wartezeit
        // Dienst neu gestartet: Weggetipptes bleibt weg, die nächste Stufe kommt
        s.destroy(); s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1); idle(5 * 60000); assertNull(full());
        idle(6 * 60000); assertEquals("20 Minuten am Handy", full().title.getText().toString());
        // noch offen beim Neustart: kommt wieder
        s.destroy(); assertNull(full()); s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1); idle(100); assertNotNull(full());
        s.destroy(); org.robolectric.shadows.ShadowSettings.setCanDrawOverlays(false);
    }
    @Test public void gespraechUeberstehtNeustartDesDienstes() throws Exception {
        android.app.Application app = RuntimeEnvironment.getApplication(); android.media.AudioManager audio = (android.media.AudioManager) app.getSystemService("audio"); nutzung(app);
        call("pause.set", "on", true, "min", 10); event(clock(), 15, "android"); event(clock(), 1, "org.example.video");
        org.robolectric.android.controller.ServiceController<Clocked> s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1);
        audio.setMode(android.media.AudioManager.MODE_IN_COMMUNICATION); idle(8 * 60000); audio.setMode(android.media.AudioManager.MODE_NORMAL); idle(1000);
        s.destroy(); Robolectric.buildService(Clocked.class).create().startCommand(0, 1); idle(5 * 60000); assertNull(warning()); idle(6 * 60000); assertEquals("10 Minuten am Handy", title());
    }
    private String talks(long t) throws Exception { JSONArray l = call("calls.talks").getJSONObject(1).getJSONArray("list"); StringBuilder b = new StringBuilder(); for (int i = 0; i < l.length(); i++) b.append(Math.round((l.getJSONArray(i).getLong(0) - t) / 60000.0)).append('-').append(Math.round((l.getJSONArray(i).getLong(1) - t) / 60000.0)).append(' '); return b.toString(); }
    @Test public void messengerAnrufeWerdenGemerkt() throws Exception {
        android.app.Application app = RuntimeEnvironment.getApplication(); android.media.AudioManager audio = (android.media.AudioManager) app.getSystemService("audio"); nutzung(app);
        call("pause.set", "on", false, "min", 10, "talks", false); assertNull(shadowOf(app).getNextStartedService());
        call("pause.set", "on", false, "min", 10, "talks", true); assertEquals(Pause.class.getName(), shadowOf(app).getNextStartedService().getComponent().getClassName()); // auch ohne Warnung
        event(clock(), 15, "android"); event(clock(), 1, "org.example.video");
        org.robolectric.android.controller.ServiceController<Clocked> s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1); long t = clock();
        assertEquals("Messenger-Anrufe werden gemerkt", String.valueOf(shadowOf(s.get()).getLastForegroundNotification().extras.get("android.title")));
        idle(30 * 60000); assertNull(warning()); // zählt keine Handyzeit
        shadowOf((android.os.PowerManager) app.getSystemService("power")).setIsInteractive(false); // auch bei dunklem Bildschirm
        int normal = android.media.AudioManager.MODE_NORMAL, comm = android.media.AudioManager.MODE_IN_COMMUNICATION, tel = android.media.AudioManager.MODE_IN_CALL;
        long[][] steps = {{comm, 12}, {normal, 20}, {tel, 10}, {normal, 10}, {comm, 3}, {tel, 3}, {normal, 10}, {comm, 5}}; for (long[] x : steps) { audio.setMode((int) x[0]); s.get().check(); idle(x[1] * 60000); }
        audio.setMode(normal); s.get().check(); idle(30000); audio.setMode(comm); s.get().check(); idle(5 * 60000 + 30000); audio.setMode(normal); s.get().check(); idle(5 * 60000); // Wechsel auf den Kopfhörer
        audio.setMode(comm); s.get().check(); idle(30000); audio.setMode(normal); s.get().check(); idle(5 * 60000); // zu kurz
        assertEquals("30-42 98-109 ", talks(t));
        // Dienst mitten im Gespräch neu gestartet: läuft es noch, zählt es ganz, sonst ist das Ende unbekannt
        audio.setMode(comm); s.get().check(); idle(60000); s.destroy(); idle(5 * 60000); s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1); idle(4 * 60000); audio.setMode(normal); s.get().check();
        assertEquals("30-42 98-109 120-130 ", talks(t));
        idle(5 * 60000); audio.setMode(comm); s.get().check(); s.destroy(); idle(60 * 60000); audio.setMode(normal); s = Robolectric.buildService(Clocked.class).create().startCommand(0, 1);
        assertEquals("30-42 98-109 120-130 ", talks(t));
        assertTrue(call("calls.forget").getBoolean(0)); assertEquals("", talks(t));
        s.destroy(); shadowOf((android.os.PowerManager) app.getSystemService("power")).setIsInteractive(true); call("pause.set", "on", false, "min", 10);
    }
    @Test public void wachBleibenUeberSechsStunden() throws Exception {
        org.robolectric.android.controller.ServiceController<KeepAlive> k = Robolectric.buildService(KeepAlive.class).create().startCommand(0, 1);
        android.os.PowerManager.WakeLock l = org.robolectric.shadows.ShadowPowerManager.getLatestWakeLock();
        idle(13 * 3600000L); assertTrue(l.isHeld()); k.destroy(); assertFalse(l.isHeld());
    }
    @Test public void garminSchluesselKurzNichtLesbar() throws Exception {
        giveKey(KEY); await(n);
        a.getSharedPreferences("tresor", 0).edit().remove("zugang").commit();
        Vault.forTest = new javax.crypto.spec.SecretKeySpec(new byte[] {1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16}, "AES");
        assertEquals("netz", call("garmin.get", "name", "hrv", "from", "2026-01-01", "to", "2026-01-01").getJSONObject(1).getString("name"));
        Vault.forTest = new javax.crypto.spec.SecretKeySpec(new byte[32], "AES");
        assertTrue(call("garmin.get", "name", "hrv", "from", "2026-01-01", "to", "2026-01-01").getBoolean(0));
    }

    /** Nachgestellter Ordner. fail: Schreiben scheitert; norename: Speicherort ohne Umbenennen */
    public static class Folder extends android.content.ContentProvider {
        static final Map<String, String> names = new LinkedHashMap<>(); static File dir; static boolean fail; static int n;
        @Override public boolean onCreate() { return true; }
        @Override public android.database.Cursor query(Uri u, String[] p, String where, String[] args, String order) {
            android.database.MatrixCursor c = new android.database.MatrixCursor(p); List<String> ids = u.getLastPathSegment().equals("children") ? new ArrayList<>(names.keySet()) : Arrays.asList(u.getLastPathSegment());
            for (String id : ids) { Object[] r = new Object[p.length]; for (int i = 0; i < p.length; i++) r[i] = p[i].equals("document_id") ? id : p[i].equals("_display_name") ? names.get(id) : p[i].equals("_size") ? (Object) new File(dir, id).length() : (Object) 1L; c.addRow(r); }
            return c;
        }
        @Override public android.os.Bundle call(String m, String arg, android.os.Bundle x) {
            Uri u = x.getParcelable("uri"); String id = u.getLastPathSegment(), name = x.getString("_display_name"); android.os.Bundle out = new android.os.Bundle();
            if (m.equals("android:createDocument")) {
                String free = name; for (int i = 1; names.containsValue(free); i++) free = name.replace(".zip", " (" + i + ").zip");
                id = "d" + ++n; names.put(id, free); try { new File(dir, id).createNewFile(); } catch (IOException e) { throw new AssertionError(e); }
                out.putParcelable("uri", android.provider.DocumentsContract.buildDocumentUriUsingTree(u, id));
            } else if (m.equals("android:deleteDocument")) { names.remove(id); new File(dir, id).delete(); }
            else if (m.equals("android:renameDocument")) names.put(id, name);
            return out;
        }
        @Override public android.os.ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException { if (fail && mode.contains("w")) throw new FileNotFoundException("voll"); return android.os.ParcelFileDescriptor.open(new File(dir, u.getLastPathSegment()), android.os.ParcelFileDescriptor.parseMode(mode)); }
        @Override public String getType(Uri u) { return null; }
        @Override public Uri insert(Uri u, android.content.ContentValues v) { return null; }
        @Override public int delete(Uri u, String s, String[] x) { return 0; }
        @Override public int update(Uri u, android.content.ContentValues v, String s, String[] x) { return 0; }
        static void put(String name, String text) throws Exception { String id = "d" + ++n; names.put(id, name); try (FileOutputStream o = new FileOutputStream(new File(dir, id))) { o.write(text.getBytes("UTF-8")); } }
        static String all() throws Exception { TreeMap<String, String> m = new TreeMap<>(); for (Map.Entry<String, String> e : names.entrySet()) try (InputStream in = new FileInputStream(new File(dir, e.getKey()))) { m.put(e.getValue(), new String(in.readAllBytes(), "UTF-8")); } return m.toString(); }
    }
    @Test public void fehlgeschlagenesBackupLaesstDasAlteStehen() throws Exception {
        Folder.names.clear(); Folder.fail = false; Folder.dir = new File(a.getCacheDir(), "ordner"); Folder.dir.mkdirs(); Robolectric.buildContentProvider(Folder.class).create("test.ordner");
        Uri tree = android.provider.DocumentsContract.buildTreeDocumentUri("test.ordner", "w"); String u = tree.toString();
        a.getContentResolver().takePersistableUriPermission(tree, 3);
        Folder.put("neu_hrv-backup.zip", "einzig"); // App starb zwischen Löschen und Umbenennen
        Folder.fail = true; assertFalse(speichern(u)); assertTrue(Folder.all(), Folder.all().contains("=einzig"));
        assertTrue(call("file.exists", "uri", u, "name", "hrv-backup.zip").getBoolean(1)); assertEquals("{hrv-backup.zip=einzig}", Folder.all());
        Folder.put("neu_hrv-backup.zip", "halb"); Folder.put("neu_hrv-backup (1).zip", "halb"); Folder.put("neu_anderes.zip", "fremd");
        Folder.fail = false; assertTrue(speichern(u)); assertEquals("{hrv-backup.zip=ABC, neu_anderes.zip=fremd}", Folder.all());
    }
    private boolean speichern(String u) throws Exception { int h = call("file.open", "kind", "dir", "uri", u, "name", "hrv-backup.zip").getInt(1); call("file.write", "h", h, "v", "QUJD"); JSONArray r = call("file.close", "h", h); if (!Folder.fail) assertTrue(r.toString(), r.getBoolean(0)); return r.getBoolean(0); }

    @Test public void handyAufDemBauch() throws Exception {
        assertFalse(call("motion.start").getBoolean(1)); // ohne Sensor
        android.hardware.SensorManager sm = (android.hardware.SensorManager) a.getSystemService("sensor");
        shadowOf(sm).addSensor(org.robolectric.shadows.ShadowSensor.newInstance(android.hardware.Sensor.TYPE_ACCELEROMETER));
        assertTrue(call("motion.start").getBoolean(1)); assertTrue(shadowOf(sm).hasListener(a.belly));
        for (int i = 0; i < 52; i++) a.belly.add(1000000L + 20 * i, i % 2 == 0 ? 0.1f : 0.3f, 2f, -9.5f); // 50 Werte je Sekunde → 10 Mittelwerte
        idle(); String s = last(); int i = s.indexOf("_event(\"motion\","); assertTrue(s, i >= 0);
        JSONObject o = new JSONObject(s.substring(s.indexOf('{', i), s.lastIndexOf('}') + 1)); JSONArray v = o.getJSONArray("v");
        assertEquals(1000050L, o.getLong("t")); assertEquals(40, v.length()); assertEquals(900, v.getInt(36)); assertEquals(2000, v.getInt(2)); assertEquals(-9500, v.getInt(3)); assertEquals(200, (v.getInt(1) + v.getInt(5)) / 2, 41);
        assertTrue(call("motion.stop").getBoolean(0)); assertFalse(shadowOf(sm).hasListener(a.belly));
    }

    @Test public void zeichenZumWechsel() throws Exception {
        android.app.NotificationManager nm = (android.app.NotificationManager) a.getSystemService("notification");
        JSONArray list = new JSONArray().put(new JSONObject().put("ms", 60000).put("text", "Handy weglegen")).put(new JSONObject().put("ms", 660000).put("text", "Handy benutzen"));
        assertTrue(call("signal.set", "list", list).getBoolean(0));
        idle(50000); assertNull(shadowOf(nm).getNotification(Signal.ID));
        idle(11000); assertEquals("Handy weglegen", String.valueOf(shadowOf(nm).getNotification(Signal.ID).extras.get("android.text")));
        assertTrue(nm.getNotificationChannel(Signal.CHANNEL).shouldVibrate());
        idle(600000); assertEquals("Handy benutzen", String.valueOf(shadowOf(nm).getNotification(Signal.ID).extras.get("android.text")));
        // beendet: nichts mehr; ohne Benachrichtigungen nur Vibration
        nm.cancelAll(); call("signal.set", "list", list); call("signal.set", "list", new JSONArray()); idle(700000); assertNull(shadowOf(nm).getNotification(Signal.ID));
        shadowOf(nm).setNotificationsEnabled(false); call("signal.set", "list", list); idle(60500); assertNull(shadowOf(nm).getNotification(Signal.ID));
        assertTrue(shadowOf((android.os.Vibrator) a.getSystemService("vibrator")).isVibrating());
    }
    @Test public void warnungFragtNachBenachrichtigungen() throws Exception {
        a.dispatch("t" + ++n, "pause.ask", "{}"); idle();
        assertArrayEquals(new String[] {Manifest.permission.POST_NOTIFICATIONS}, shadowOf(a).getLastRequestedPermission().requestedPermissions);
        a.onRequestPermissionsResult(shadowOf(a).getLastRequestedPermission().requestCode, new String[0], new int[0]); assertTrue(await(n).getJSONObject(1).getBoolean("notes"));
        org.robolectric.shadows.ShadowSettings.setCanDrawOverlays(false); shadowOf((android.app.NotificationManager) a.getSystemService("notification")).setNotificationsEnabled(false); assertEquals("{\"notes\":false,\"over\":false}", call("pause.status").getJSONObject(1).toString());
        org.robolectric.shadows.ShadowSettings.setCanDrawOverlays(true); assertTrue(call("pause.status").getJSONObject(1).getBoolean("over"));
        call("pause.over"); android.content.Intent o = shadowOf(a).getNextStartedActivity(); assertEquals("android.settings.action.MANAGE_OVERLAY_PERMISSION package:" + a.getPackageName(), o.getAction() + " " + o.getData());
        call("pause.open"); assertEquals("android.settings.APP_NOTIFICATION_SETTINGS", shadowOf(a).getNextStartedActivity().getAction());
    }

    /** Nachgestellte Anrufliste: merkt sich, was abgefragt wurde */
    public static class CallList extends android.content.ContentProvider {
        static String asked;
        @Override public boolean onCreate() { return true; }
        @Override public android.database.Cursor query(Uri u, String[] p, String where, String[] args, String order) {
            asked = u + " " + Arrays.toString(p) + " " + where;
            android.database.MatrixCursor m = new android.database.MatrixCursor(p); m.addRow(new Object[] {1767225600000L, 600}); m.addRow(new Object[] {1767229200000L, 301}); return m;
        }
        @Override public String getType(Uri u) { return null; }
        @Override public Uri insert(Uri u, android.content.ContentValues v) { return null; }
        @Override public int delete(Uri u, String s, String[] x) { return 0; }
        @Override public int update(Uri u, android.content.ContentValues v, String s, String[] x) { return 0; }
    }
    @Test public void telefonateNurBeginnUndDauer() throws Exception {
        Robolectric.buildContentProvider(CallList.class).create("call_log"); CallList.asked = null;
        assertFalse(call("calls.status").getBoolean(1));
        assertEquals("NotAllowedError", call("calls.get", "min", 300).getJSONObject(1).getString("name")); assertNull(CallList.asked);
        a.dispatch("t" + ++n, "calls.ask", "{}"); idle();
        assertArrayEquals(new String[] {Manifest.permission.READ_CALL_LOG}, shadowOf(a).getLastRequestedPermission().requestedPermissions);
        a.onRequestPermissionsResult(shadowOf(a).getLastRequestedPermission().requestCode, new String[0], new int[0]);
        assertFalse(await(n).getBoolean(1));
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.READ_CALL_LOG);
        assertTrue(call("calls.ask").getBoolean(1));
        assertEquals("[[1767225600000,600],[1767229200000,301]]", call("calls.get", "min", 300).getJSONArray(1).toString());
        assertEquals("content://call_log/calls [date, duration] type IN (1,2) AND duration >= 300", CallList.asked); // weder Nummer noch Name
    }

    @Test public void abdunkelnBlendetLeistenAusUndWiederEin() throws Exception {
        android.view.View v = a.getWindow().getDecorView(); int m = android.view.View.SYSTEM_UI_FLAG_FULLSCREEN | android.view.View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | android.view.View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY;
        call("bar", "color", "#ffd569"); int before = v.getSystemUiVisibility();
        assertTrue(call("full", "on", true).getBoolean(0)); assertEquals(before | m, v.getSystemUiVisibility());
        call("full", "on", false); assertEquals(before, v.getSystemUiVisibility());
        call("full", "on", true); call("hello"); assertEquals(before, v.getSystemUiVisibility()); // Seite neu geladen
    }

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
