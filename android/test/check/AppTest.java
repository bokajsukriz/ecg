package de.ekglogger.test;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;
import android.Manifest;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.os.Looper;
import android.view.WindowManager;
import com.sun.net.httpserver.HttpServer;
import java.net.InetSocketAddress;
import java.util.*;
import java.util.concurrent.TimeUnit;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;

/** Alle Werte erfunden. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 33) // im Abbild von Android 14 fehlt eine Klasse, dort startet keine Activity
public class AppTest {
    static final String KEY = "erfundener-schluessel", TOKEN = "aaa.bbb.ccc";
    HttpServer server; int tokenStatus = 200; final List<String> seen = Collections.synchronizedList(new ArrayList<String>());

    @Before public void up() throws Exception {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", x -> {
            String path = x.getRequestURI().toString(), auth = x.getRequestHeaders().getFirst("Authorization"), body = "{\"value\":5}";
            seen.add(x.getRequestMethod() + " " + path + " " + auth + " " + x.getRequestHeaders().getFirst("User-Agent") + " " + x.getRequestHeaders().getFirst("Content-Length"));
            int status = 200;
            if (path.equals(Garmin.TOKEN_PATH)) { status = tokenStatus; body = TOKEN + "\n"; }
            else if (!("Bearer " + TOKEN).equals(auth)) status = 401;
            else if (path.contains("/stress/")) status = 400;
            else if (path.contains("/heartRateZones")) { status = 302; x.getResponseHeaders().set("Location", "/weg"); }
            else if (path.contains("/hrv/daily/")) status = 204;
            else if (path.contains("/steps/")) body = "[]";
            else if (path.contains("/dailySleep?")) body = "{\"dto\":{\"deepSeconds\":4321,\"note\":\"Geheimtext\",\"none\":null},\"byDay\":{\"2026-01-02\":77},\"levels\":[[1,2]]}";
            byte[] b = body.getBytes("UTF-8");
            x.sendResponseHeaders(status, status == 204 ? -1 : b.length);
            if (status != 204) x.getResponseBody().write(b);
            x.close();
        });
        server.start();
        MainActivity.garminBase = "http://127.0.0.1:" + server.getAddress().getPort();
    }
    @After public void down() { server.stop(0); }

    private void waitFor(MainActivity a) throws Exception {
        for (int i = 0; i < 200 && !a.garminGo.isEnabled(); i++) { Thread.sleep(25); shadowOf(Looper.getMainLooper()).idle(); }
        assertTrue(a.garminGo.isEnabled());
    }
    private MainActivity open() { return Robolectric.buildActivity(MainActivity.class).setup().get(); }

    @Test public void garminBerichtOhneWerteUndSchluessel() throws Exception {
        assertEquals("https://personal.connectapi.garmin.com", Garmin.BASE);
        MainActivity a = open();
        assertTrue((a.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE) != 0);
        a.key.setText(" " + KEY + "\n");
        a.garminGo.performClick();
        assertEquals("", a.key.getText().toString());
        waitFor(a);
        String r = a.report.getText().toString();
        assertTrue(r, r.contains("15 von 19 Abfragen liefern Daten"));
        for (String s : new String[] {"dto.deepSeconds: Zahl", "dto.none: leer", "byDay.<variabel>: Zahl", "levels[][]: Zahl", "Stress: abgelehnt (HTTP 400)", "Pulszonen: abgelehnt (HTTP 302)", "HRV, Übersicht: leer", "Schritte: keine Werte"}) assertTrue(s, r.contains(s));
        for (String s : new String[] {"4321", "Geheimtext", "2026-01-02", KEY, TOKEN}) assertFalse(s, r.contains(s));
        assertEquals(20, seen.size());
        assertEquals("POST " + Garmin.TOKEN_PATH + " ApiKey " + KEY + " EKG-Test/1.0 0", seen.get(0));
        for (String s : seen.subList(1, 20)) { assertTrue(s, s.startsWith("GET ")); assertFalse(s, s.contains(KEY)); assertFalse(s, s.contains("/weg")); }
        assertFalse(seen.toString().matches("(?s).*(menstrual|userprofile|download).*"));
    }
    @Test public void garminFehlerWerdenErklaert() throws Exception {
        for (Object[] c : new Object[][] {{401, "abgelehnt"}, {500, "Internetanschluss"}, {429, "Zu viele"}, {503, "HTTP 503"}}) {
            seen.clear();
            tokenStatus = (Integer) c[0];
            MainActivity a = open();
            a.key.setText(KEY);
            a.garminGo.performClick();
            waitFor(a);
            assertTrue(a.garminStatus.getText().toString(), a.garminStatus.getText().toString().contains((String) c[1]));
            assertEquals(1, seen.size()); // keine Wiederholung
        }
        MainActivity a = open();
        a.garminGo.performClick();
        assertTrue(a.garminStatus.getText().toString().contains("zuerst den Schlüssel"));
    }

    static byte[] ecg(long ts, int n) { byte[] b = new byte[10 + 3 * n]; for (int i = 0; i < 8; i++) b[1 + i] = (byte) (ts >> 8 * i); return b; }
    @Test public void paketeWerdenRichtigGezaehlt() {
        Frames f = new Frames();
        f.heartRate(new byte[] {0x10, 60, 0, 4, 0, 4});
        f.heartRate(new byte[] {0x19, (byte) 0x2c, 1, 9, 9, 0, 4});
        assertEquals(300, f.lastHr); assertEquals(3, f.rr);
        long step = Math.round(73 / 130.0 * 1e9), t = 5_000_000_000_000_000_000L / 8;
        for (int i = 0; i < 10; i++) if (i != 4) f.ecg(ecg(t + i * step, 73), Math.round(i * step / 1e6));
        assertEquals(73, f.lost); assertEquals(8 * 73, f.samples);
        f.ecg(new byte[] {1}, 0); assertEquals(1, f.badFrames);
    }
    @Test public void gurtOhneRechteUndOhneFund() {
        MainActivity a = open();
        a.strapGo.performClick();
        assertArrayEquals(new String[] {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}, shadowOf(a).getLastRequestedPermission().requestedPermissions);
        a.onRequestPermissionsResult(1, new String[0], new int[0]);
        assertTrue(a.strapStatus.getText().toString().contains("Erlaubnis"));
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT);
        shadowOf(BluetoothAdapter.getDefaultAdapter()).setEnabled(true);
        a.strapGo.performClick();
        assertEquals("Suche Gurt …", a.strapStatus.getText().toString());
        shadowOf(Looper.getMainLooper()).idleFor(41, TimeUnit.SECONDS);
        assertTrue(a.strapStatus.getText().toString().contains("Kein Polar-Gurt gefunden"));
        assertTrue(a.strapGo.isEnabled());
    }

    static UUID id(String s) { return UUID.fromString(s); }
    @Test public void gurtVollstaendigerAblauf() {
        shadowOf(RuntimeEnvironment.getApplication()).grantPermissions(Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT);
        BluetoothAdapter ad = BluetoothAdapter.getDefaultAdapter();
        shadowOf(ad).setEnabled(true);
        MainActivity a = open();
        a.strapGo.performClick();
        BluetoothDevice other = ad.getRemoteDevice("00:11:22:33:44:01"), polar = ad.getRemoteDevice("00:11:22:33:44:02");
        shadowOf(other).setName("Kopfhörer"); shadowOf(polar).setName("Polar H10 00000000");
        ScanCallback cb = shadowOf(ad.getBluetoothLeScanner()).getScanCallbacks().iterator().next();
        for (BluetoothDevice d : new BluetoothDevice[] {other, polar, polar}) cb.onScanResult(1, new ScanResult(d, null, -50, 0));
        idle();
        assertEquals(0, shadowOf(other).getBluetoothGatts().size());
        assertEquals(1, shadowOf(polar).getBluetoothGatts().size());
        assertTrue(shadowOf(ad.getBluetoothLeScanner()).getScanCallbacks().isEmpty());
        BluetoothGatt g = shadowOf(polar).getBluetoothGatts().get(0);
        org.robolectric.shadows.ShadowBluetoothGatt sg = shadowOf(g);
        BluetoothGattCallback c = sg.getGattCallback();
        String base = "-0000-1000-8000-00805f9b34fb", pmd = "-02e7-f387-1cad-8acd2d8df0c8";
        BluetoothGattCharacteristic bat = ch(sg, "0000180f" + base, "00002a19" + base), hr = ch(sg, "0000180d" + base, "00002a37" + base);
        BluetoothGattService ps = new BluetoothGattService(id("fb005c80" + pmd), 0);
        BluetoothGattCharacteristic cp = add(sg, ps, "fb005c81" + pmd), data = add(sg, ps, "fb005c82" + pmd);
        sg.addDiscoverableService(ps);
        bat.setValue(new byte[] {80});
        c.onConnectionStateChange(g, 0, BluetoothProfile.STATE_CONNECTED);
        idle();
        assertEquals("[2, 0, 0, 1, -126, 0, 1, 1, 14, 0]", Arrays.toString(sg.getLatestWrittenBytes()));
        say(c, g, cp, 0xf0, 2, 0, 6);                       // EKG läuft schon: stoppen, neu starten
        shadowOf(Looper.getMainLooper()).idleFor(400, TimeUnit.MILLISECONDS);
        assertEquals("[3, 0]", Arrays.toString(sg.getLatestWrittenBytes()));
        say(c, g, cp, 0xf0, 3, 0, 0);
        shadowOf(Looper.getMainLooper()).idleFor(400, TimeUnit.MILLISECONDS);
        assertEquals(10, sg.getLatestWrittenBytes().length);
        say(c, g, cp, 0xf0, 2, 0, 0);
        for (int s = 0; s < 61; s++) {
            hr.setValue(new byte[] {0x10, 60, 0, 4}); c.onCharacteristicChanged(g, hr);
            data.setValue(ecg(1_000_000_000L * (s + 1), 130)); c.onCharacteristicChanged(g, data);
            shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS);
        }
        String r = a.report.getText().toString();
        assertTrue(r, r.contains("Gurt-Test: vollständig") && r.contains("MTU 232, Akku 80 %") && r.contains("130,0 pro Sekunde") && r.contains("fehlend: 0"));
        shadowOf(Looper.getMainLooper()).idleFor(1, TimeUnit.SECONDS);
        assertEquals("[3, 0]", Arrays.toString(sg.getLatestWrittenBytes()));
        assertTrue(sg.isClosed());
        assertTrue(a.strapGo.isEnabled());
    }
    private static void idle() { shadowOf(Looper.getMainLooper()).idle(); }
    private static void say(BluetoothGattCallback c, BluetoothGatt g, BluetoothGattCharacteristic x, int... v) {
        byte[] b = new byte[v.length]; for (int i = 0; i < b.length; i++) b[i] = (byte) v[i];
        x.setValue(b); c.onCharacteristicChanged(g, x); idle();
    }
    private static BluetoothGattCharacteristic ch(org.robolectric.shadows.ShadowBluetoothGatt sg, String s, String c) {
        BluetoothGattService v = new BluetoothGattService(id(s), 0);
        BluetoothGattCharacteristic x = add(sg, v, c);
        sg.addDiscoverableService(v);
        return x;
    }
    private static BluetoothGattCharacteristic add(org.robolectric.shadows.ShadowBluetoothGatt sg, BluetoothGattService s, String c) {
        BluetoothGattCharacteristic x = new BluetoothGattCharacteristic(id(c), 2 | 8 | 16, 1 | 16);
        x.addDescriptor(new BluetoothGattDescriptor(id("00002902-0000-1000-8000-00805f9b34fb"), 1 | 16));
        s.addCharacteristic(x);
        sg.allowCharacteristicNotification(x);
        return x;
    }
}
