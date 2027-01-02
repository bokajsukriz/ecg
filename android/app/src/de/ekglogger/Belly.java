package de.ekglogger;

import android.content.Context;
import android.hardware.*;
import android.os.SystemClock;
import org.json.*;

/**
 * Handy auf dem Bauch (Atemübung): Beschleunigungssensor in voller Auflösung, im Web-Teil gäbe es ihn nur auf 0,1 m/s² gerundet.
 * Läuft nur zwischen start() und stop(). Je 100 ms ein Mittelwert, das filtert auch die Vibration heraus; gesendet wird etwa einmal pro Sekunde.
 */
class Belly implements SensorEventListener {
    interface Events { void motion(JSONObject data); }
    static final int BIN_MS = 100, SEND = 10;
    private final SensorManager m; private final Events out;
    private JSONArray v = new JSONArray(); private long base, bin = -1; private double x, y, z; private int n, have;
    private boolean on;
    Belly(Context c, Events out) { m = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE); this.out = out; }

    /** false: Das Handy hat keinen Beschleunigungssensor */
    boolean start() {
        stop();
        Sensor s = m == null ? null : m.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        return on = s != null && m.registerListener(this, s, 20000);
    }
    void stop() {
        if (on) { m.unregisterListener(this); close(); send(); }
        on = false; bin = -1; n = have = 0; v = new JSONArray();
    }
    @Override public void onSensorChanged(SensorEvent e) {
        add(System.currentTimeMillis() - (SystemClock.elapsedRealtimeNanos() - e.timestamp) / 1000000L, e.values[0], e.values[1], e.values[2]);
    }
    /** ms: Uhrzeit des Messwerts; Werte in m/s² */
    void add(long ms, float ax, float ay, float az) {
        long b = ms / BIN_MS;
        if (b != bin) { close(); bin = b; }
        x += ax; y += ay; z += az; n++;
        if (have >= SEND) send();
    }
    private void close() {
        if (n > 0) {
            long t = bin * BIN_MS + BIN_MS / 2;
            if (have == 0) base = t;
            v.put(t - base).put(Math.round(1000 * x / n)).put(Math.round(1000 * y / n)).put(Math.round(1000 * z / n)); have++;
        }
        x = y = z = 0; n = 0;
    }
    private void send() {
        if (have == 0) return;
        try { out.motion(new JSONObject().put("t", base).put("v", v)); } catch (JSONException e) { throw new AssertionError(e); }
        v = new JSONArray(); have = 0;
    }
    @Override public void onAccuracyChanged(Sensor s, int a) { }
}
