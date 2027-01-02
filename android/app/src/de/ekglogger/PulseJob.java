package de.ekglogger;

import android.app.job.*;
import android.content.*;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

/**
 * Holt den Puls des laufenden Tages, tagsüber etwa alle 30 min, von 23 bis 9 Uhr alle 2 bis 3 h, auch wenn die App geschlossen ist: eine Abfrage je Lauf, ohne Hinweis und ohne WebView.
 * Den Auftrag mit dem Tageslimit gibt der Web-Teil (docs/garmin.js, arm), das Ergebnis liegt bis zum nächsten Öffnen in einer privaten Datei (collect).
 * Wann genau er läuft, entscheidet Android. Nach einer gescheiterten Anmeldung ruht er, bis die App wieder offen war.
 */
public class PulseJob extends JobService {
    static final int ID = 7; static final long EVERY = 30 * 60000, NIGHT = 2 * 3600000; // nachts frühestens nach NIGHT, also beim nächsten Lauf danach
    static final String ORDER = "puls-auftrag.json", FOUND = "puls-neu.json"; // { on, day, used, most, stop, last: letzte Abfrage (ms) } und { rev, day, n, blocked, at, json }
    private static final Object LOCK = new Object(); // nie während einer Abfrage halten: Die Startseite wartet darauf

    /** Auftrag des Web-Teils: used Abfragen sind am Tag day schon verbraucht, ab most ruht der Hintergrund */
    static void set(Context c, JSONObject o) throws Exception {
        JobScheduler s = (JobScheduler) c.getSystemService(JOB_SCHEDULER_SERVICE);
        synchronized (LOCK) {
            boolean on = o.optBoolean("on") && new Vault(c).has("schluessel");
            Pause.write(c, ORDER, new JSONObject().put("on", on).put("day", o.optString("day")).put("used", o.optInt("used")).put("most", o.optInt("most")).put("last", Pause.read(c, ORDER).optLong("last")));
            JobInfo is = s.getPendingJob(ID);
            if (!on) s.cancel(ID);
            else if (is == null || is.getIntervalMillis() != EVERY) s.schedule(new JobInfo.Builder(ID, new ComponentName(c, PulseJob.class)).setPeriodic(EVERY) // sonst finge der Abstand mit jedem Öffnen neu an
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setRequiresBatteryNotLow(true).setPersisted(true).build());
        }
    }
    /** Was seit dem letzten Öffnen dazukam; null, wenn nichts */
    static JSONObject found(Context c) { synchronized (LOCK) { JSONObject o = Pause.read(c, FOUND); return o.length() == 0 ? null : o; } }
    /** Der Web-Teil hat den Stand rev gespeichert. Kam inzwischen Neues dazu, bleibt es liegen. */
    static void got(Context c, long rev) { synchronized (LOCK) { if (Pause.read(c, FOUND).optLong("rev") == rev) drop(c); } }
    static void drop(Context c) { synchronized (LOCK) { new File(c.getFilesDir(), FOUND).delete(); } }
    static void forget(Context c) {
        synchronized (LOCK) { new File(c.getFilesDir(), ORDER).delete(); drop(c); ((JobScheduler) c.getSystemService(JOB_SCHEDULER_SERVICE)).cancel(ID); }
    }

    private static JSONObject today(Context c, String day) throws JSONException {
        JSONObject f = Pause.read(c, FOUND);
        return day.equals(f.optString("day")) ? f : new JSONObject().put("day", day).put("n", 0);
    }
    private static void keep(Context c, JSONObject f) throws Exception { Pause.write(c, FOUND, f.put("rev", Math.max(System.currentTimeMillis(), f.optLong("rev") + 1))); }

    private static boolean night(long now) { Calendar k = Calendar.getInstance(); k.setTimeInMillis(now); int h = k.get(Calendar.HOUR_OF_DAY); return h >= 23 || h < 9; }

    static void work(Context c, Garmin g, long now) throws Exception {
        String day = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date(now));
        synchronized (LOCK) {
            JSONObject o = Pause.read(c, ORDER), f = today(c, day);
            if (!o.optBoolean("on") || o.optBoolean("stop") || f.optBoolean("blocked")) return;
            if ((day.equals(o.optString("day")) ? o.optInt("used") : 0) + f.optInt("n") >= o.optInt("most")) return;
            long ago = now - o.optLong("last");
            if (night(now) && ago >= 0 && ago < NIGHT) return;
            Pause.write(c, ORDER, o.put("last", now));
            keep(c, f.put("n", f.optInt("n") + 1)); // vorher zählen, auch wenn die Abfrage scheitert
        }
        String json = null, failed = null;
        try { json = g.get("puls-tag", day, day); } catch (Garmin.Failed e) { failed = e.code; }
        synchronized (LOCK) {
            JSONObject o = Pause.read(c, ORDER);
            if (!o.optBoolean("on")) return; // inzwischen getrennt oder ausgeschaltet
            if ("schluessel".equals(failed) || "pause".equals(failed)) { Pause.write(c, ORDER, o.put("stop", true)); return; }
            if (json == null && !"grenze".equals(failed)) return;
            JSONObject f = today(c, day);
            if (json != null) f.put("at", System.currentTimeMillis()).put("json", json); else f.put("blocked", true);
            keep(c, f);
        }
    }
    @Override public boolean onStartJob(final JobParameters p) {
        if (MainActivity.shown) return false; // die offene App holt selbst
        new Thread(new Runnable() { public void run() {
            try { work(PulseJob.this, new Garmin(MainActivity.garminBase, new Vault(PulseJob.this)), System.currentTimeMillis()); } catch (Exception e) { /* beim nächsten Lauf wieder */ }
            jobFinished(p, false);
        } }, "puls").start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters p) { return false; }
}
