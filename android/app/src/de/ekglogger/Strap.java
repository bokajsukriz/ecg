package de.ekglogger;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.*;
import android.os.*;
import android.util.Base64;
import android.widget.ArrayAdapter;
import java.util.*;
import org.json.*;

/**
 * Bluetooth für den Web-Teil, nachgebaut wie Web Bluetooth (docs/native.js); das Polar-Protokoll selbst bleibt in docs/ble.js.
 * Alles läuft im Hauptthread. Android erlaubt nur einen offenen Auftrag je Verbindung, deshalb die Warteschlange.
 */
@SuppressLint("MissingPermission") // MainActivity fragt die Rechte vorher ab
@SuppressWarnings("deprecation")   // die alten Aufrufe laufen auf allen Android-Versionen ab 8
class Strap extends BluetoothGattCallback {
    interface Events { void event(String type, JSONObject data); }
    private static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private static final int READ = 0, WRITE = 1, ON = 2, OFF = 3;
    private static class Op { int kind; UUID service, ch; byte[] value; Reply reply; }

    private final MainActivity act; private final Events out;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final SharedPreferences known;
    private final ArrayDeque<Op> queue = new ArrayDeque<>(); private Op cur;
    private BluetoothGatt gatt; private Reply connecting; private boolean ready, retried, discovering; private String address; private long freeAt;
    private ScanCallback scan;

    Strap(MainActivity act, Events out) { this.act = act; this.out = out; known = act.getSharedPreferences("gurte", Context.MODE_PRIVATE); }
    private static BluetoothAdapter adapter() { return BluetoothAdapter.getDefaultAdapter(); }
    private static boolean on() { BluetoothAdapter a = adapter(); return a != null && a.isEnabled(); }

    // ---- Suchen und auswählen
    JSONArray devices() throws JSONException {
        JSONArray a = new JSONArray();
        for (Map.Entry<String, ?> e : known.getAll().entrySet()) a.put(new JSONObject().put("id", e.getKey()).put("name", e.getValue()));
        return a;
    }
    private void stopScan() {
        if (scan == null) return;
        try { BluetoothLeScanner s = adapter().getBluetoothLeScanner(); if (s != null) s.stopScan(scan); } catch (RuntimeException e) { /* Bluetooth inzwischen aus */ }
        scan = null;
    }
    private boolean startScan(ScanCallback cb, List<ScanFilter> filters) {
        stopScan();
        BluetoothLeScanner s = on() ? adapter().getBluetoothLeScanner() : null;
        if (s == null) return false;
        scan = cb;
        s.startScan(filters, new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb);
        return true;
    }
    /** Auswahl wie der Dialog von Chrome: Geräte, deren Name mit prefix beginnt */
    void choose(final String prefix, final Reply reply) {
        final ArrayList<String> ids = new ArrayList<>();
        final ArrayAdapter<String> names = new ArrayAdapter<>(act, android.R.layout.simple_list_item_1);
        final boolean[] done = {false};
        final AlertDialog d = new AlertDialog.Builder(act).setTitle("Suche Gurt …").setAdapter(names, new DialogInterface.OnClickListener() { public void onClick(DialogInterface x, int i) {
            done[0] = true; stopScan();
            String id = ids.get(i), name = names.getItem(i);
            known.edit().clear().putString(id, name).apply(); // nur der zuletzt gewählte Gurt
            try { reply.ok(new JSONObject().put("id", id).put("name", name)); } catch (JSONException e) { throw new AssertionError(e); }
        } }).setNegativeButton("Abbrechen", null).create();
        d.setOnDismissListener(new DialogInterface.OnDismissListener() { public void onDismiss(DialogInterface x) { if (!done[0]) { done[0] = true; stopScan(); reply.fail("NotFoundError", "Kein Gurt ausgewählt"); } } });
        boolean ok = startScan(new ScanCallback() {
            @Override public void onScanResult(int type, final ScanResult r) { ui.post(new Runnable() { public void run() {
                String n = r.getScanRecord() == null ? null : r.getScanRecord().getDeviceName();
                if (n == null) n = r.getDevice().getName();
                if (done[0] || n == null || !n.startsWith(prefix) || ids.contains(r.getDevice().getAddress())) return;
                ids.add(r.getDevice().getAddress()); names.add(n);
                d.setTitle("Gurt wählen");
            } }); }
            @Override public void onScanFailed(final int code) { ui.post(new Runnable() { public void run() { if (!done[0]) { done[0] = true; d.dismiss(); reply.fail("NetworkError", "Suche nicht möglich (Fehler " + code + ")"); } } }); }
        }, Collections.<ScanFilter>emptyList());
        if (!ok) { done[0] = true; reply.fail("NetworkError", "Bluetooth ist ausgeschaltet"); return; }
        d.show();
    }

    // ---- Verbinden
    private final Runnable connectTimeout = new Runnable() { public void run() { failConnect("Zeitüberschreitung"); } };
    void connect(final String id, final Reply reply) {
        if (gatt != null && ready && id.equals(address)) { reply.ok(null); return; }
        if (connecting != null) { reply.fail("NetworkError", "Es wird schon verbunden"); return; }
        if (!BluetoothAdapter.checkBluetoothAddress(id)) { reply.fail("NetworkError", "Unbekannter Gurt"); return; }
        close();
        connecting = reply; address = id; retried = false;
        ui.postDelayed(connectTimeout, 30000);
        ui.postDelayed(new Runnable() { public void run() { if (connecting == reply) begin(false); } }, Math.max(0, freeAt - SystemClock.uptimeMillis()));
    }
    private void begin(boolean search) {
        if (!on()) { failConnect("Bluetooth ist ausgeschaltet"); return; }
        final BluetoothDevice dev = adapter().getRemoteDevice(address);
        if (!search && dev.getType() != BluetoothDevice.DEVICE_TYPE_UNKNOWN) { open(dev); return; }
        // Android kennt den Gurt nicht (mehr): erst kurz suchen, sonst rät es die Art der Adresse
        final Reply mine = connecting;
        final Runnable[] late = new Runnable[1];
        late[0] = new Runnable() { public void run() { if (connecting == mine && gatt == null) { stopScan(); open(dev); } } };
        boolean ok = startScan(new ScanCallback() { @Override public void onScanResult(int t, final ScanResult r) { ui.post(new Runnable() { public void run() {
            if (connecting != mine || gatt != null || !r.getDevice().getAddress().equals(address)) return;
            ui.removeCallbacks(late[0]); stopScan(); open(r.getDevice());
        } }); } }, Collections.singletonList(new ScanFilter.Builder().setDeviceAddress(address).build()));
        ui.postDelayed(late[0], ok ? 8000 : 0);
    }
    private void open(BluetoothDevice dev) {
        discovering = false;
        gatt = dev.connectGatt(act, false, this, BluetoothDevice.TRANSPORT_LE);
        if (gatt == null) failConnect("Verbindung nicht möglich");
    }
    private void failConnect(String why) {
        Reply r = connecting; connecting = null;
        close();
        if (r != null) r.fail("NetworkError", why);
    }
    /** Trennen und alles freigeben; offene Aufträge scheitern. Kein Ereignis: Der Web-Teil weiß es, weil er es wollte. */
    void disconnect() {
        if (connecting != null) failConnect("Abgebrochen"); else close();
    }
    private void close() {
        ui.removeCallbacks(connectTimeout); stopScan();
        final BluetoothGatt g = gatt;
        gatt = null; ready = false;
        dropQueue();
        if (g == null) return;
        g.disconnect();
        ui.postDelayed(new Runnable() { public void run() { g.close(); } }, 300); // Android braucht dazwischen einen Moment
        freeAt = SystemClock.uptimeMillis() + 500;
        ui.removeCallbacks(rest); ui.postDelayed(rest, 180000);
    }
    /** Erst nach 3 Minuten ohne Verbindung endet der Dauerhinweis: Aus dem Hintergrund ließe er sich nicht neu starten. */
    private final Runnable rest = new Runnable() { public void run() { if (gatt == null) KeepAlive.stop(act); } };
    void destroy() { disconnect(); ui.removeCallbacks(rest); KeepAlive.stop(act); }

    private void discover() { if (gatt != null && !discovering) { discovering = true; if (!gatt.discoverServices()) failConnect("Dienste nicht lesbar"); } }
    @Override public void onConnectionStateChange(final BluetoothGatt g, final int status, final int state) { ui.post(new Runnable() { public void run() {
        if (g != gatt) return;
        if (state == BluetoothProfile.STATE_CONNECTED) {
            if (!g.requestMtu(232)) discover();
            else ui.postDelayed(new Runnable() { public void run() { if (g == gatt) discover(); } }, 3000); // falls die Antwort ausbleibt
        } else if (state == BluetoothProfile.STATE_DISCONNECTED) {
            if (connecting != null) {
                gatt = null; g.close();
                if (retried) { failConnect("Verbindung fehlgeschlagen (Status " + status + ")"); return; }
                retried = true;
                final Reply mine = connecting;
                ui.postDelayed(new Runnable() { public void run() { if (connecting == mine && gatt == null) begin(true); } }, 500);
            } else { close(); out.event("bt.gone", new JSONObject()); }
        }
    } }); }
    @Override public void onMtuChanged(final BluetoothGatt g, int mtu, int status) { ui.post(new Runnable() { public void run() { if (g == gatt) discover(); } }); }
    @Override public void onServicesDiscovered(final BluetoothGatt g, final int status) { ui.post(new Runnable() { public void run() {
        if (g != gatt || connecting == null) return;
        if (status != 0) { failConnect("Dienste nicht lesbar (Status " + status + ")"); return; }
        Reply r = connecting; connecting = null; ready = true;
        ui.removeCallbacks(connectTimeout); ui.removeCallbacks(rest);
        KeepAlive.start(act);
        r.ok(null);
    } }); }

    // ---- Lesen, schreiben, Datenströme
    private static UUID uuid(String s) { return UUID.fromString(s); }
    boolean has(String service, String ch) {
        BluetoothGattService s = gatt == null ? null : gatt.getService(uuid(service));
        return s != null && (ch == null || s.getCharacteristic(uuid(ch)) != null);
    }
    void read(String s, String c, Reply r) { add(READ, s, c, null, r); }
    void write(String s, String c, String b64, Reply r) { add(WRITE, s, c, Base64.decode(b64, Base64.DEFAULT), r); }
    void notify(String s, String c, boolean on, Reply r) { add(on ? ON : OFF, s, c, null, r); }
    private void add(int kind, String s, String c, byte[] v, Reply r) {
        if (gatt == null || !ready) { r.fail("NetworkError", "Gurt nicht verbunden"); return; }
        Op o = new Op(); o.kind = kind; o.service = uuid(s); o.ch = uuid(c); o.value = v; o.reply = r;
        queue.add(o); pump();
    }
    private final Runnable opTimeout = new Runnable() { public void run() { end(null, "Der Gurt antwortet nicht"); } };
    private void pump() {
        if (cur != null || gatt == null) return;
        cur = queue.poll();
        if (cur == null) return;
        BluetoothGattService s = gatt.getService(cur.service);
        BluetoothGattCharacteristic c = s == null ? null : s.getCharacteristic(cur.ch);
        boolean ok = false;
        if (c == null) { /* unten */ }
        else if (cur.kind == READ) ok = gatt.readCharacteristic(c);
        else if (cur.kind == WRITE) { c.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT); c.setValue(cur.value); ok = gatt.writeCharacteristic(c); }
        else {
            BluetoothGattDescriptor d = c.getDescriptor(CCCD);
            if (d != null && gatt.setCharacteristicNotification(c, cur.kind == ON)) {
                boolean notify = (c.getProperties() & BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0;
                d.setValue(cur.kind == OFF ? BluetoothGattDescriptor.DISABLE_NOTIFICATION_VALUE : notify ? BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE : BluetoothGattDescriptor.ENABLE_INDICATION_VALUE);
                ok = gatt.writeDescriptor(d);
            }
        }
        if (ok) ui.postDelayed(opTimeout, 10000); else end(null, "Der Gurt nimmt den Auftrag nicht an");
    }
    private void end(Object value, String error) {
        ui.removeCallbacks(opTimeout);
        Op o = cur; cur = null;
        if (o != null) { if (error == null) o.reply.ok(value); else o.reply.fail("NetworkError", error); }
        pump();
    }
    private void dropQueue() {
        ui.removeCallbacks(opTimeout);
        ArrayList<Op> all = new ArrayList<>(queue);
        if (cur != null) all.add(0, cur);
        cur = null; queue.clear();
        for (Op o : all) o.reply.fail("NetworkError", "Verbindung getrennt");
    }
    private void finished(final BluetoothGatt g, final boolean mine, final Object value, final int status) { ui.post(new Runnable() { public void run() {
        if (g == gatt && cur != null && mine) end(value, status == 0 ? null : "Der Gurt meldet Status " + status);
    } }); }
    private static String b64(byte[] v) { return v == null ? "" : Base64.encodeToString(v, Base64.NO_WRAP); }
    @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, int status) { Op o = cur; finished(g, o != null && o.kind == READ && o.ch.equals(c.getUuid()), b64(c.getValue()), status); }
    @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) { Op o = cur; finished(g, o != null && o.kind == WRITE && o.ch.equals(c.getUuid()), null, status); }
    @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) { Op o = cur; finished(g, o != null && o.kind >= ON && o.ch.equals(d.getCharacteristic().getUuid()), null, status); }
    @Override public void onCharacteristicChanged(final BluetoothGatt g, BluetoothGattCharacteristic c) {
        final JSONObject o = new JSONObject();
        try { o.put("s", c.getService().getUuid().toString()).put("c", c.getUuid().toString()).put("v", b64(c.getValue())); } catch (JSONException e) { return; }
        ui.post(new Runnable() { public void run() { if (g == gatt) out.event("bt.value", o); } });
    }
}
