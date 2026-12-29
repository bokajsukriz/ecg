package de.ekglogger.test;

import android.annotation.SuppressLint;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.util.Collections;
import java.util.Locale;
import java.util.UUID;

/** Sucht einen Polar-Gurt, verbindet ihn und zählt 60 s lang Puls, RR-Abstände und EKG-Werte. Speichert nichts. */
@SuppressLint("MissingPermission") // MainActivity fragt die Rechte vorher ab
@SuppressWarnings("deprecation")   // die alten Aufrufe laufen auf allen Android-Versionen ab 8
class Strap extends BluetoothGattCallback {
    interface Listener { void status(String text); void done(String report); }
    static final int SECONDS = 60;
    private static final UUID HR_S = u16("180d"), HR_C = u16("2a37"), BAT_S = u16("180f"), BAT_C = u16("2a19"), CCCD = u16("2902");
    private static final UUID PMD_S = pmd("80"), PMD_CP = pmd("81"), PMD_DATA = pmd("82");
    private static final byte[] START = {2, 0, 0, 1, (byte) 0x82, 0, 1, 1, 0x0e, 0}, STOP = {3, 0};
    private static UUID u16(String s) { return UUID.fromString("0000" + s + "-0000-1000-8000-00805f9b34fb"); }
    private static UUID pmd(String s) { return UUID.fromString("fb005c" + s + "-02e7-f387-1cad-8acd2d8df0c8"); }

    private final Context ctx; private final BluetoothAdapter adapter; private final Listener out;
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final Frames data = new Frames();
    private BluetoothLeScanner scanner; private BluetoothGatt gatt;
    private boolean finished, running, restarted; private int battery = -1, mtu = 23, step; private long t0, connectMs;

    Strap(Context ctx, BluetoothAdapter adapter, Listener out) { this.ctx = ctx; this.adapter = adapter; this.out = out; }

    private final ScanCallback scan = new ScanCallback() {
        @Override public void onScanResult(int type, ScanResult r) { found(r); }
        @Override public void onScanFailed(final int code) { ui.post(new Runnable() { public void run() { finish("Suche nicht möglich (Fehler " + code + ")."); } }); }
    };
    private final Runnable timeout = new Runnable() { public void run() {
        finish(gatt == null ? "Kein Polar-Gurt gefunden. Ist er angefeuchtet und angelegt? Ist er noch mit der EKG-App oder einer anderen App verbunden, diese bitte ganz schließen."
            : "Der Gurt wurde gefunden, die Verbindung kam aber nicht rechtzeitig zustande (Schritt " + step + ").");
    } };
    private final Runnable tick = new Runnable() { public void run() {
        if (finished) return;
        int s = (int) ((SystemClock.elapsedRealtime() - t0) / 1000);
        if (s >= SECONDS) { finish(null); return; }
        out.status("Messe … noch " + (SECONDS - s) + " s · Puls " + data.lastHr + " · " + data.samples + " EKG-Werte");
        ui.postDelayed(this, 1000);
    } };

    void start() {
        scanner = adapter.getBluetoothLeScanner();
        if (scanner == null) { finish("Bluetooth ist ausgeschaltet."); return; }
        out.status("Suche Gurt …");
        t0 = SystemClock.elapsedRealtime();
        ui.postDelayed(timeout, 40000);
        scanner.startScan(Collections.<ScanFilter>emptyList(), new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), scan);
    }
    private void found(final ScanResult r) { ui.post(new Runnable() { public void run() {
        String name = r.getScanRecord() == null ? null : r.getScanRecord().getDeviceName();
        if (name == null) name = r.getDevice().getName();
        if (finished || gatt != null || name == null || !name.startsWith("Polar")) return;
        scanner.stopScan(scan);
        out.status("Verbinde …");
        t0 = SystemClock.elapsedRealtime();
        gatt = r.getDevice().connectGatt(ctx, false, Strap.this, BluetoothDevice.TRANSPORT_LE);
    } }); }

    // Android erlaubt immer nur einen offenen Bluetooth-Auftrag: jeder Schritt startet erst nach der Antwort auf den vorigen
    private void next(final int n) { ui.post(new Runnable() { public void run() {
        if (finished) return;
        step = n;
        boolean ok = true;
        if (n == 1) { if (!gatt.requestMtu(232)) next(2); }
        else if (n == 2) ok = gatt.discoverServices();
        else if (n == 3) { BluetoothGattCharacteristic c = ch(BAT_S, BAT_C); if (c == null || !gatt.readCharacteristic(c)) next(4); }
        else if (n == 4) ok = subscribe(HR_S, HR_C, false);
        else if (n == 5) ok = subscribe(PMD_S, PMD_CP, true);
        else if (n == 6) ok = subscribe(PMD_S, PMD_DATA, false);
        else if (n == 7) ok = command(START);
        if (!ok) finish("Der Gurt hat Schritt " + n + " nicht angenommen.");
    } }); }
    private BluetoothGattCharacteristic ch(UUID s, UUID c) { BluetoothGattService v = gatt.getService(s); return v == null ? null : v.getCharacteristic(c); }
    private boolean subscribe(UUID s, UUID c, boolean indicate) {
        BluetoothGattCharacteristic x = ch(s, c);
        BluetoothGattDescriptor d = x == null ? null : x.getDescriptor(CCCD);
        if (d == null || !gatt.setCharacteristicNotification(x, true)) return false;
        d.setValue(indicate ? BluetoothGattDescriptor.ENABLE_INDICATION_VALUE : BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE);
        return gatt.writeDescriptor(d);
    }
    private boolean command(byte[] cmd) {
        BluetoothGattCharacteristic c = ch(PMD_S, PMD_CP);
        if (c == null) return false;
        c.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
        c.setValue(cmd);
        return gatt.writeCharacteristic(c);
    }

    @Override public void onConnectionStateChange(BluetoothGatt g, final int status, final int state) {
        if (state == BluetoothProfile.STATE_CONNECTED) next(1);
        else if (state == BluetoothProfile.STATE_DISCONNECTED) ui.post(new Runnable() { public void run() { finish((running ? "Verbindung während der Messung abgebrochen" : "Verbindung fehlgeschlagen") + " (Status " + status + ")."); } });
    }
    @Override public void onMtuChanged(BluetoothGatt g, int m, int status) { if (status == 0) mtu = m; if (step == 1) next(2); }
    @Override public void onServicesDiscovered(BluetoothGatt g, int status) { next(3); }
    @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, int status) {
        byte[] v = c.getValue();
        if (status == 0 && v != null && v.length > 0) battery = v[0] & 0xff;
        next(4);
    }
    @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, final int status) {
        if (status == 0) next(step + 1);
        else ui.post(new Runnable() { public void run() { finish("Der Gurt lehnt die Daten ab (Schritt " + step + ", Status " + status + ")."); } });
    }
    @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) {
        byte[] v = c.getValue();
        if (c.getUuid().equals(HR_C)) data.heartRate(v);
        else if (c.getUuid().equals(PMD_DATA)) data.ecg(v, SystemClock.elapsedRealtime());
        else if (c.getUuid().equals(PMD_CP) && v != null && v.length >= 4 && (v[0] & 0xff) == 0xf0) answer(v[1], v[3]);
    }
    /** Antwort auf START bzw. STOP. Läuft das EKG schon (6), einmal stoppen und neu starten, wie in docs/ble.js */
    private void answer(final byte op, final byte err) { ui.post(new Runnable() { public void run() {
        if (finished || running) return;
        if (op == 3) { ui.postDelayed(new Runnable() { public void run() { next(7); } }, 300); return; }
        if (err == 6 && !restarted) { restarted = true; ui.postDelayed(new Runnable() { public void run() { if (!finished) command(STOP); } }, 300); return; }
        if (err != 0) { finish("EKG-Start abgelehnt (Fehler " + err + ")."); return; }
        running = true;
        ui.removeCallbacks(timeout);
        connectMs = SystemClock.elapsedRealtime() - t0;
        t0 = SystemClock.elapsedRealtime();
        tick.run();
    } }); }

    void cancel() { finish("Abgebrochen."); }

    private void finish(String problem) {
        if (finished) return;
        finished = true;
        ui.removeCallbacks(timeout); ui.removeCallbacks(tick);
        try { if (scanner != null) scanner.stopScan(scan); } catch (RuntimeException e) { /* Bluetooth inzwischen aus */ }
        final BluetoothGatt g = gatt;
        if (g != null) {
            if (running) command(STOP);
            ui.postDelayed(new Runnable() { public void run() { g.disconnect(); g.close(); } }, running ? 500 : 0);
        }
        StringBuilder r = new StringBuilder(problem == null ? "Gurt-Test: vollständig\n" : "Gurt-Test: " + problem + "\n");
        if (running) synchronized (data) {
            r.append(String.format(Locale.GERMANY, "Verbunden nach %.1f s, MTU %d, Akku %s\n", connectMs / 1000.0, mtu, battery < 0 ? "unbekannt" : battery + " %"));
            r.append("Pulspakete: ").append(data.hrPackets).append(", RR-Abstände: ").append(data.rr).append('\n');
            r.append(String.format(Locale.GERMANY, "EKG: %d Werte in %d Paketen, %.1f pro Sekunde (erwartet etwa 130), fehlend: %d, unlesbar: %d\n", data.samples, data.ecgPackets, data.rate(), data.lost, data.badFrames));
        }
        out.done(r.toString());
    }
}
