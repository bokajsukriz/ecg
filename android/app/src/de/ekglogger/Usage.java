package de.ekglogger;

import android.app.AppOpsManager;
import android.app.usage.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import org.json.*;

/**
 * Bildschirmzeit aus den Nutzungsdaten, die Android ohnehin führt. Weiter geht, von wann bis wann der entsperrte Bildschirm an war und welche App dabei
 * vorn war, damit sich Apps ausnehmen lassen (etwa Meditation). Was in den Apps passiert, meldet Android nicht. Hier wird nichts gespeichert oder verschickt.
 */
class Usage {
    /** Bildschirm an/aus meldet Android erst ab Version 9 */
    static final boolean SUPPORTED = Build.VERSION.SDK_INT >= 28;
    private static final long BOOT = 60000;
    private final Context c;
    Usage(Context c) { this.c = c; }

    boolean granted() {
        AppOpsManager m = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
        int mode = m.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED || (mode == AppOpsManager.MODE_DEFAULT && c.checkCallingOrSelfPermission("android.permission.PACKAGE_USAGE_STATS") == PackageManager.PERMISSION_GRANTED);
    }
    JSONObject status() throws JSONException { return new JSONObject().put("supported", SUPPORTED).put("granted", SUPPORTED && granted()); }

    /** Einstellungsseite öffnen: „Nutzungsdatenzugriff“, möglichst gleich für diese App, oder die App-Info (dort steht „Eingeschränkte Einstellungen zulassen“) */
    void open(boolean info) {
        Uri me = Uri.fromParts("package", c.getPackageName(), null);
        if (info) { c.startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, me)); return; }
        try { c.startActivity(new Intent(android.provider.Settings.ACTION_USAGE_ACCESS_SETTINGS, me)); }
        catch (RuntimeException e) { c.startActivity(new Intent(android.provider.Settings.ACTION_USAGE_ACCESS_SETTINGS)); }
    }

    /** Name der App, wie er auf dem Startbildschirm steht; die Paketkennung, wenn sie nicht (mehr) installiert ist */
    private String label(String pkg) {
        try { PackageManager m = c.getPackageManager(); return String.valueOf(m.getApplicationLabel(m.getApplicationInfo(pkg, 0))); }
        catch (PackageManager.NameNotFoundException e) { return pkg; }
    }
    /** { first: ältestes Ereignis oder null, now, on: [[von, bis, Paket], …], apps: { Paket: Name } } in ms. Ereignisse hebt Android rund 10 Tage auf. */
    JSONObject get(long from) throws JSONException {
        long now = System.currentTimeMillis(); JSONArray on = new JSONArray(); JSONObject apps = new JSONObject(); long first = spans(from, now, on, apps);
        return new JSONObject().put("first", first == 0 ? JSONObject.NULL : (Object) first).put("now", now).put("on", on).put("apps", apps);
    }
    /** Füllt on und, wenn gewünscht, die App-Namen → ältestes Ereignis oder 0 */
    long spans(long from, long now, JSONArray on, JSONObject apps) throws JSONException {
        long first = 0, last = 0, woke = 0, since = 0; // since: seit wann der Abschnitt läuft, 0 = gar nicht
        boolean lit = false, locked = false;
        String app = "", was = ""; // App vorn; App des laufenden Abschnitts
        UsageEvents all = ((UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE)).queryEvents(from, now);
        UsageEvents.Event e = new UsageEvents.Event();
        while (all != null && all.getNextEvent(e)) {
            long t = e.getTimeStamp(), end = t;
            if (first == 0) first = t;
            switch (e.getEventType()) {
                case 15: // SCREEN_INTERACTIVE; war er schon an, ist das Handy dazwischen abgestürzt: letztes Lebenszeichen gilt
                    if (since != 0) { add(on, apps, since, last, was); since = 0; }
                    lit = true; woke = t; break;
                case 16: lit = false; break; // SCREEN_NON_INTERACTIVE
                case 17: locked = true; break; // KEYGUARD_SHOWN
                case 18: locked = false; break; // KEYGUARD_HIDDEN
                case 1: app = e.getPackageName() == null ? "" : e.getPackageName(); break; // ACTIVITY_RESUMED: gilt, bis die nächste App vorn ist
                case 26: case 27: // DEVICE_SHUTDOWN, DEVICE_STARTUP. Beim Hochfahren trägt Android beide oft erst kurz nach „Bildschirm an“ ein, in wechselnder Folge: Dann bleibt er an
                    if (woke != 0 && t - woke <= BOOT) break;
                    lit = false; if (e.getEventType() == 27) end = last; break; // ohne Herunterfahren davor gilt das letzte Lebenszeichen
                default:
            }
            boolean use = lit && !locked;
            if (since != 0 && (!use || !app.equals(was))) { add(on, apps, since, end, was); since = 0; }
            if (use && since == 0) { since = t; was = app; }
            last = t;
        }
        if (since != 0) add(on, apps, since, now, was);
        return first;
    }
    private void add(JSONArray on, JSONObject apps, long a, long b, String pkg) throws JSONException {
        if (b <= a) return;
        on.put(new JSONArray().put(a).put(b).put(pkg));
        if (apps != null && !pkg.isEmpty() && !apps.has(pkg)) apps.put(pkg, label(pkg));
    }
}
