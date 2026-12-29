package de.ekglogger.test;

/** Datenpakete des Polar H10 zählen; Aufbau wie in docs/ble.js (Heart Rate Measurement und PMD-EKG, 130 Hz, 3 Byte je Wert). */
class Frames {
    int hrPackets, rr, lastHr, ecgPackets, samples, lost, badFrames;
    long firstEcgMs, lastEcgMs;
    private long lastTs;

    static int u8(byte[] b, int i) { return b[i] & 0xff; }

    synchronized void heartRate(byte[] b) {
        if (b == null || b.length < 2) return;
        int flags = u8(b, 0), o = (flags & 1) != 0 ? 3 : 2;
        if (b.length < o) return;
        lastHr = o == 3 ? u8(b, 1) | u8(b, 2) << 8 : u8(b, 1);
        if ((flags & 8) != 0) o += 2;
        if ((flags & 16) != 0) for (; o + 1 < b.length; o += 2) rr++;
        hrPackets++;
    }
    synchronized void ecg(byte[] b, long nowMs) {
        if (b == null || b.length < 13 || u8(b, 0) != 0 || u8(b, 9) != 0) { badFrames++; return; }
        long ts = 0; // Zeitpunkt des letzten Werts in ns
        for (int i = 8; i >= 1; i--) ts = ts << 8 | u8(b, i);
        int n = (b.length - 10) / 3;
        if (lastTs != 0) lost += Math.max(0, (int) Math.round((ts - lastTs) / 1e9 * 130) - n);
        lastTs = ts;
        if (ecgPackets++ == 0) firstEcgMs = nowMs; else samples += n; // das erste Paket legt nur den Startpunkt fest
        lastEcgMs = nowMs;
    }
    synchronized double rate() { return lastEcgMs > firstEcgMs ? samples * 1000.0 / (lastEcgMs - firstEcgMs) : 0; }
}
