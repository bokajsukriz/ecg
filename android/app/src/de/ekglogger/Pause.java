package de.ekglogger;

import android.app.*;
import android.content.*;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.media.*;
import android.os.*;
import android.telecom.TelecomManager;
import java.io.*;
import java.util.*;
import org.json.*;

/**
 * Warnung nach langer Handyzeit am Stück. Läuft als eigener kleiner Prozess ohne WebView neben der App, damit sie dafür nicht im Speicher bleiben muss.
 * Gezählt wird wie bei „Am Stück“ (docs/screentime.js): ab 5 min ohne Bildschirm oder nur in ausgenommenen Apps beginnt die Zählung neu.
 * Mit „Über anderen Apps einblenden“ überlagert die Warnung den ganzen Bildschirm, bis man sie wegtippt (PauseView.java), sonst kommt sie als Hinweis.
 * Nachgesehen wird nur bei eingeschaltetem Bildschirm und erst, wenn die Grenze frühestens erreicht sein kann. 
 * Gespeichert werden die Einstellung und der Stand der Warnung (weggetippt, Gespräche), damit beides einen Neustart des Dienstes übersteht.
 * Daneben merkt sich der Dienst auf Wunsch Beginn und Ende von Messenger- und Videoanrufen, die nicht in der Anrufliste stehen. Dafür allein läuft er auch ohne Warnung.
 */
public class Pause extends Service {
    static final long GAP = 5 * 60000, BACK = 12 * 3600000; // Pause wie PAUSE_MS in screentime.js; so weit zurück wird gelesen
    static final String RUNS = "pause-laeuft", WARN = "pause";
    private static final Set<String> PHONE = new HashSet<>(Arrays.asList("com.android.dialer", "com.google.android.dialer", "com.samsung.android.dialer", "com.android.incallui", "com.samsung.android.incallui", "com.android.server.telecom", "com.android.phone"));

    // ---- Einstellung: Datei statt SharedPreferences, weil zwei Prozesse sie lesen
    static final String CONFIG = "pause.json", STATE = "pause-stand.json", TALKS = "gespraeche.json"; // die erste schreibt nur die App, die anderen nur dieser Dienst
    /** Umbenennen ersetzt in einem Zug: Wer gleichzeitig liest, sieht die alte oder die neue Fassung. AtomicFile verwirft beim Lesen eine gerade entstehende. */
    private static void write(Context c, String name, JSONObject o) throws IOException {
        File f = new File(c.getFilesDir(), name), tmp = new File(c.getFilesDir(), name + ".neu");
        try (FileOutputStream s = new FileOutputStream(tmp)) { s.write(o.toString().getBytes("UTF-8")); s.getFD().sync(); }
        if (!tmp.renameTo(f)) throw new IOException("nicht gespeichert");
    }
    private static JSONObject read(Context c, String name) {
        try (FileInputStream s = new FileInputStream(new File(c.getFilesDir(), name))) {
            ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[8192];
            for (int n; (n = s.read(buf)) > 0; ) b.write(buf, 0, n);
            return new JSONObject(b.toString("UTF-8"));
        } catch (IOException | JSONException e) { return new JSONObject(); }
    }
    /** { on, min, skip: { Paket: zählt nicht mit }, quiet: bis dahin (ms) nicht warnen, talks: Messenger-Anrufe merken } */
    static JSONObject config(Context c) { return read(c, CONFIG); }
    static void set(Context c, JSONObject o) throws IOException {
        write(c, CONFIG, o);
        if (wanted(o)) start(c); else c.stopService(new Intent(c, Pause.class));
    }
    /** Ohne Warnung erfährt der Dienst erst ab Android 12 von einem Anruf, ohne dauernd nachzusehen */
    static final boolean TALKS_ALONE = Build.VERSION.SDK_INT >= 31;
    private static boolean wanted(JSONObject o) { return o.optBoolean("on") || TALKS_ALONE && o.optBoolean("talks"); }
    private static final long TALK_MIN = 60000, TALK_GAP = 60000; private static final int TALKS_MAX = 500;
    /** Gemerkte Messenger- und Videoanrufe [[von, bis], …] in ms. Mit welcher App oder mit wem, weiß Android hier nicht */
    static JSONArray talks(Context c) { JSONArray l = read(c, TALKS).optJSONArray("list"); return l == null ? new JSONArray() : l; }
    static void forgetTalks(Context c) { new File(c.getFilesDir(), TALKS).delete(); }
    /** Kurze Unterbrechungen, etwa beim Wechsel auf den Kopfhörer, trennen ein Gespräch nicht */
    private static void addTalk(Context c, long from, long to) {
        try {
            JSONArray old = talks(c), l = new JSONArray(); JSONArray last = old.optJSONArray(old.length() - 1);
            boolean join = last != null && from >= last.optLong(1) && from - last.optLong(1) <= TALK_GAP;
            if (!join && to - from < TALK_MIN) return;
            for (int i = Math.max(0, old.length() - TALKS_MAX + 1); i < old.length() - (join ? 1 : 0); i++) l.put(old.get(i));
            l.put(new JSONArray().put(join ? last.optLong(0) : from).put(to));
            write(c, TALKS, new JSONObject().put("list", l));
        } catch (IOException | JSONException e) { /* dann fehlt dieses Gespräch */ }
    }
    static void start(Context c) {
        if (!Usage.SUPPORTED || !wanted(config(c))) return;
        try { c.startForegroundService(new Intent(c, Pause.class)); } catch (RuntimeException e) { /* gerade nicht erlaubt: beim nächsten Öffnen der App wieder */ }
    }
    /** Nach Neustart des Handys und nach einem Update weitermachen */
    public static class Again extends BroadcastReceiver {
        @Override public void onReceive(Context c, Intent i) { if (Intent.ACTION_BOOT_COMPLETED.equals(i.getAction()) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(i.getAction())) start(c); }
    }
    /** { notes: Hinweis erlaubt, over: darf den ganzen Bildschirm überlagern } */
    static JSONObject status(Context c) throws JSONException { return new JSONObject().put("notes", notesAllowed(c)).put("over", PauseView.allowed(c)); }
    private static boolean notesAllowed(Context c) {
        NotificationManager m = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE); NotificationChannel k = m.getNotificationChannel(WARN);
        return m.areNotificationsEnabled() && (k == null || k.getImportance() != NotificationManager.IMPORTANCE_NONE);
    }

    // ---- Zählen
    interface Skip { boolean is(String pkg); }
    /** Laufende Phase → { Beginn, aktive Zeit, 1 = gerade jetzt aktiv } in ms, { 0, 0, 0 } nach einer Pause. on: [[von, bis, Paket], …], talks: Gespräche [von, bis], beide zeitlich geordnet */
    static long[] phase(JSONArray on, List<long[]> talks, long now, Skip skip) throws JSONException {
        long start = 0, sum = 0, end = 0;
        for (int i = 0; i < on.length(); i++) {
            JSONArray s = on.getJSONArray(i); long a = s.getLong(0), b = s.getLong(1);
            if (skip.is(s.getString(2))) continue;
            List<long[]> parts = new ArrayList<>();
            for (long[] t : talks) { if (t[1] <= a || t[0] >= b) continue; if (t[0] > a) parts.add(new long[] {a, t[0]}); a = t[1]; }
            if (a < b) parts.add(new long[] {a, b});
            for (long[] p : parts) { if (sum == 0 || p[0] - end >= GAP) { start = p[0]; sum = 0; } sum += p[1] - p[0]; end = p[1]; }
        }
        return sum == 0 || now - end >= GAP ? new long[3] : new long[] {start, sum, end >= now ? 1 : 0};
    }
    /** Eigene Auswahl zuerst; sonst zählen PAISPace, Telefon und Karten (Navigation) nicht mit */
    Skip skip() {
        final JSONObject own = config.optJSONObject("skip") == null ? new JSONObject() : config.optJSONObject("skip");
        TelecomManager t = (TelecomManager) getSystemService(TELECOM_SERVICE); final String dialer = t == null ? null : t.getDefaultDialerPackage();
        return new Skip() { public boolean is(String p) {
            if (own.has(p)) return own.optBoolean(p);
            if (p.equals(getPackageName()) || PHONE.contains(p) || p.equals(dialer)) return true;
            try { return getPackageManager().getApplicationInfo(p, 0).category == ApplicationInfo.CATEGORY_MAPS; } catch (PackageManager.NameNotFoundException e) { return false; }
        } };
    }

    private final Handler h = new Handler(Looper.getMainLooper());
    private final Runnable check = new Runnable() { public void run() { check(); } };
    private final BroadcastReceiver screen = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { h.removeCallbacks(check); if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) hide(); else check(); } };
    private JSONObject config = new JSONObject();
    private final List<long[]> talks = new ArrayList<>(); private long talkFrom; private boolean talkCall, talkOld; // laufendes Gespräch: auch als Telefonat geführt, vor dem Neustart des Dienstes begonnen
    private long phase, level, levelLimit; // levelLimit: Grenze, für die level gilt
    private long open; private PauseView view; // Minuten der noch nicht weggetippten Warnung, 0 = keine; ihr Fenster, solange es zu sehen ist
    private long ready; // ab wann der Knopf dieser Warnung etwas annimmt (uptimeMillis), 0 = noch nicht gezeigt
    private String saved = "";
    private Object modes; // AudioManager.OnModeChangedListener, ab Android 12
    private NotificationManager notes;

    long now() { return System.currentTimeMillis(); } // Tests stellen die Uhr
    private long limit() { return Math.max(1000, Math.round(config.optDouble("min", 10) * 60000)); }
    private int mode() { return ((AudioManager) getSystemService(AUDIO_SERVICE)).getMode(); }
    private void save() {
        try {
            JSONArray t = new JSONArray(); for (long[] x : talks) t.put(new JSONArray().put(x[0]).put(x[1]));
            JSONObject o = new JSONObject().put("phase", phase).put("level", level).put("limit", levelLimit).put("open", open).put("talkFrom", talkFrom).put("talkCall", talkCall).put("talks", t); String s = o.toString();
            if (s.equals(saved)) return;
            write(this, STATE, o); saved = s;
        } catch (IOException | JSONException e) { /* dann gilt der Stand nur bis zum nächsten Neustart des Dienstes */ }
    }
    private void restore() {
        JSONObject o = read(this, STATE); JSONArray t = o.optJSONArray("talks"); long old = now() - BACK;
        phase = o.optLong("phase"); level = o.optLong("level"); levelLimit = o.optLong("limit"); open = o.optLong("open"); talkFrom = o.optLong("talkFrom");
        if (talkFrom < old) talkFrom = 0;
        talkCall = o.optBoolean("talkCall"); talkOld = talkFrom != 0;
        for (int i = 0; t != null && i < t.length(); i++) { JSONArray x = t.optJSONArray(i); if (x != null && x.optLong(1) > old) talks.add(new long[] {x.optLong(0), x.optLong(1)}); }
    }
    /** Gespräche, auch über WhatsApp und Ähnliches, erkennt man am Tonmodus; dafür braucht es keine Erlaubnis */
    private boolean talking() {
        int m = mode(); boolean on = m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_IN_COMMUNICATION; long now = now();
        if (on && talkFrom == 0) { talkFrom = now; talkCall = m == AudioManager.MODE_IN_CALL; save(); }
        else if (m == AudioManager.MODE_IN_CALL && !talkCall) { talkCall = true; save(); } // steht in der Anrufliste
        if (on) talkOld = false;
        if (!on && talkFrom != 0) {
            if (config.optBoolean("talks") && !talkCall && !talkOld) addTalk(this, talkFrom, now); // talkOld: geendet, während der Dienst nicht lief, das Ende ist unbekannt
            talkOld = false; talks.add(new long[] {talkFrom, now}); talkFrom = 0; if (talks.size() > 50) talks.remove(0); save();
        }
        return on;
    }
    void check() {
        h.removeCallbacks(check);
        boolean talk = talking();
        if (!config.optBoolean("on")) { hide(); return; } // nur für die Gespräche da: Android meldet jeden Wechsel
        if (talk || mode() != AudioManager.MODE_NORMAL) hide(); // auch wenn es gerade klingelt
        if (!((PowerManager) getSystemService(POWER_SERVICE)).isInteractive()) { hide(); return; } // der nächste Blick folgt mit dem Einschalten
        long wait = 60000, now = now(), limit = limit();
        long quiet = config.optLong("quiet") - now;
        if (quiet > 0) { hide(); h.postDelayed(check, quiet); return; } // im Handy-Vergleich gehört die Zeit am Handy zur Messung
        if (!talk) try {
            Usage u = new Usage(this); JSONArray on = new JSONArray();
            if (u.granted()) u.spans(now - BACK, now, on, null);
            long[] p = phase(on, talks, now, skip());
            if (p[0] != phase) { phase = p[0]; level = 0; }
            if (p[1] == 0) { notes.cancel(3); open = 0; } // Pause gemacht: erledigt
            long l = p[1] / limit;
            if (l > level && p[2] == 1) { level = l; warn(l * limit / 60000); }
            if (open != 0 && p[2] == 1 && mode() == AudioManager.MODE_NORMAL) show(); else hide(); // in Telefon, Karten, PAISPace und gesperrt nie im Weg
            save();
            wait = open != 0 ? 1000 : l > level ? 30000 : Math.max(1000, (l + 1) * limit - p[1]); // erreicht, aber gerade in einer ausgenommenen App: gleich noch einmal
        } catch (JSONException | RuntimeException e) { /* beim nächsten Mal wieder */ }
        h.postDelayed(check, wait);
    }
    private PendingIntent open() { return PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE); }
    private void warn(long min) {
        if (PauseView.allowed(this)) {
            open = min; ready = 0; if (view != null) view.minutes(min);
            ((Vibrator) getSystemService(VIBRATOR_SERVICE)).vibrate(VibrationEffect.createOneShot(250, VibrationEffect.DEFAULT_AMPLITUDE), new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION).build());
        } else note(min);
    }
    private void show() {
        if (view != null) return;
        if (ready == 0) ready = SystemClock.uptimeMillis() + PauseView.HOLD;
        PauseView v = new PauseView(new android.view.ContextThemeWrapper(this, getApplicationInfo().theme), ready, new Runnable() { public void run() { open = 0; save(); hide(); check(); } });
        v.minutes(open);
        try { v.show(); view = v; } catch (RuntimeException e) { long min = open; open = 0; note(min); } // Freigabe gerade entzogen
    }
    private void hide() { if (view != null) { view.hide(); view = null; } }
    private void note(long min) {
        notes.notify(3, new Notification.Builder(this, WARN).setSmallIcon(getApplicationInfo().icon).setContentTitle(min + " Minuten am Handy")
            .setContentText("Leg es am besten kurz weg. Nach 5 Minuten Pause zählt es neu.").setCategory(Notification.CATEGORY_REMINDER).setContentIntent(open()).setAutoCancel(true).build());
    }

    @Override public void onCreate() {
        restore();
        notes = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        notes.createNotificationChannel(new NotificationChannel(RUNS, "Handyzeit wird gezählt", NotificationManager.IMPORTANCE_MIN));
        NotificationChannel w = new NotificationChannel(WARN, "Warnung bei langer Handyzeit", NotificationManager.IMPORTANCE_HIGH); // blendet sich oben ein
        w.setSound(null, null); w.enableVibration(true); w.setVibrationPattern(new long[] {0, 250}); // kein Ton, nur einmal kurz vibrieren
        notes.createNotificationChannel(w);
        IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_ON); f.addAction(Intent.ACTION_SCREEN_OFF); f.addAction(Intent.ACTION_USER_PRESENT);
        registerReceiver(screen, f); // das sendet nur Android selbst
        if (Build.VERSION.SDK_INT >= 31) {
            AudioManager.OnModeChangedListener l = new AudioManager.OnModeChangedListener() { public void onModeChanged(int m) { check(); } };
            ((AudioManager) getSystemService(AUDIO_SERVICE)).addOnModeChangedListener(getMainExecutor(), l); modes = l;
        }
    }
    @Override public int onStartCommand(Intent i, int flags, int id) {
        config = config(this); final boolean warns = config.optBoolean("on"); if (limit() != levelLimit) { level = 0; levelLimit = limit(); }
        try {
            startForeground(2, new Notification.Builder(this, RUNS).setSmallIcon(getApplicationInfo().icon).setContentTitle(warns ? "Handyzeit wird gezählt" : "Messenger-Anrufe werden gemerkt")
                .setContentText(warns ? "Warnt nach " + Math.round(limit() / 60000.0) + " Minuten am Stück." : "Nur Beginn und Ende.").setContentIntent(open()).setOngoing(true).build());
        } catch (RuntimeException e) { stopSelf(); return START_NOT_STICKY; }
        if (!warns) { notes.cancel(3); open = 0; }
        if (!wanted(config)) { stopSelf(); return START_NOT_STICKY; }
        check();
        return START_STICKY; // beendet Android den Dienst, startet es ihn wieder
    }
    @Override public void onDestroy() {
        h.removeCallbacks(check); hide(); unregisterReceiver(screen); notes.cancel(3);
        if (modes != null) ((AudioManager) getSystemService(AUDIO_SERVICE)).removeOnModeChangedListener((AudioManager.OnModeChangedListener) modes);
    }
    @Override public IBinder onBind(Intent i) { return null; }
}
