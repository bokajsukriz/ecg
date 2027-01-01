package de.ekglogger;

import android.app.*;
import android.content.*;
import android.media.AudioAttributes;
import android.os.*;
import org.json.*;

/**
 * Zeichen zu festen Zeiten während einer Messung (Wechsel im Handy-Vergleich). Der Web-Teil kann das nicht selbst: Im Hintergrund laufen seine Zeitgeber
 * verspätet, und vibrieren darf er dort nicht. Der Prozessor bleibt so lange wach, weil der Gurt verbunden ist (KeepAlive).
 */
class Signal {
    static final String CHANNEL = "wechsel"; static final int ID = 4;
    private static final long[] BUZZ = {0, 400, 200, 400};
    private final Context c; private final Handler h = new Handler(Looper.getMainLooper());
    Signal(Context c) { this.c = c; }

    /** list: [{ ms (ab jetzt), text }]; ersetzt alles Geplante, eine leere Liste beendet es */
    void set(JSONArray list) throws JSONException {
        cancel();
        for (int i = 0; i < list.length(); i++) {
            final String text = list.getJSONObject(i).getString("text");
            h.postDelayed(new Runnable() { public void run() { show(text); } }, Math.max(0, list.getJSONObject(i).getLong("ms")));
        }
    }
    void cancel() { h.removeCallbacksAndMessages(null); }
    private void show(String text) {
        NotificationManager m = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        NotificationChannel k = new NotificationChannel(CHANNEL, "Zeichen während der Messung", NotificationManager.IMPORTANCE_HIGH); // blendet sich oben ein, mit dem üblichen Ton
        k.enableVibration(true); k.setVibrationPattern(BUZZ); m.createNotificationChannel(k);
        if (!m.areNotificationsEnabled() || m.getNotificationChannel(CHANNEL).getImportance() == NotificationManager.IMPORTANCE_NONE) { // dann wenigstens spürbar
            Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.vibrate(VibrationEffect.createWaveform(BUZZ, -1), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
            return;
        }
        m.notify(ID, new Notification.Builder(c, CHANNEL).setSmallIcon(c.getApplicationInfo().icon).setContentTitle("Handy-Vergleich").setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
            .setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE)).setAutoCancel(true).build());
    }
}
