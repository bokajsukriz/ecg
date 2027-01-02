package de.ekglogger;

import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

/** Dauerhinweis, solange der Gurt verbunden ist: Android beendet die App dann nicht im Hintergrund und lässt den Prozessor wach. */
public class KeepAlive extends Service {
    private static final String CHANNEL = "gurt";
    private static final long HOURS = 3600 * 1000L;
    private PowerManager.WakeLock lock;
    private final Handler h = new Handler(Looper.getMainLooper());
    /** Endet von selbst, falls der Dienst hängen bleibt; solange er läuft, wird rechtzeitig verlängert */
    private final Runnable renew = new Runnable() { public void run() { lock.acquire(6 * HOURS); h.postDelayed(renew, 5 * HOURS); } };

    static void start(Context c) {
        try { c.startForegroundService(new Intent(c, KeepAlive.class)); }
        catch (RuntimeException e) { /* aus dem Hintergrund nicht erlaubt: Verbindung läuft trotzdem, nur ohne Schutz */ }
    }
    static void stop(Context c) { c.stopService(new Intent(c, KeepAlive.class)); }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        NotificationManager m = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        m.createNotificationChannel(new NotificationChannel(CHANNEL, "Gurt verbunden", NotificationManager.IMPORTANCE_LOW));
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification n = new Notification.Builder(this, CHANNEL).setSmallIcon(getApplicationInfo().icon).setContentTitle("Gurt verbunden")
            .setContentText("Die Messung läuft auch bei ausgeschaltetem Bildschirm weiter.").setContentIntent(open).setOngoing(true).build();
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, 16 /* connectedDevice */); else startForeground(1, n);
        } catch (RuntimeException e) { stopSelf(); return START_NOT_STICKY; }
        if (lock == null) {
            lock = ((PowerManager) getSystemService(POWER_SERVICE)).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ekg:gurt");
            lock.setReferenceCounted(false);
        }
        h.removeCallbacks(renew); renew.run();
        return START_NOT_STICKY;
    }
    @Override public void onDestroy() { h.removeCallbacks(renew); if (lock != null && lock.isHeld()) lock.release(); lock = null; }
    @Override public void onTaskRemoved(Intent i) { stopSelf(); }
    @Override public IBinder onBind(Intent i) { return null; }
}
