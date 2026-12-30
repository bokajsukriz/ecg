package de.ekglogger;

import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.*;
import java.util.regex.*;
import org.json.*;

/**
 * Neue Versionen von GitHub Pages, wo auch die Web-App liegt (docs/apk), ohne Zugangsdaten. Übertragen wird nur die Anfrage selbst.
 * Installiert wird nur, was denselben Paketnamen, dieselbe Signatur und eine höhere Versionsnummer hat: Wer das GitHub-Konto übernimmt, kann ohne
 * den Signaturschlüssel nichts unterschieben. Android prüft die Signatur beim Installieren noch einmal selbst.
 */
class Updater {
    static final String BASE = "https://bokajsukriz.github.io/ecg/apk/", PACKAGE = "de.paispace";
    private static final int MAX_BYTES = 60 * 1024 * 1024;
    private static final Pattern VERSION = Pattern.compile("^(\\d{1,3})\\.(\\d{1,2})\\.(\\d{1,2})$");

    static class Failed extends Exception { final String code; Failed(String code, String text) { super(text); this.code = code; } }

    private final MainActivity a; private final String base; private final boolean test;
    /** base: nur Tests nennen eine andere Adresse */
    Updater(MainActivity a, String base) { this.a = a; this.base = base; this.test = !BASE.equals(base); }

    File file() { return new File(a.getCacheDir(), "update.apk"); }

    /** Nur verschlüsselt und nur zu dieser einen Adresse */
    boolean allowed(URL u) {
        if (test) return u.getHost().equals("127.0.0.1");
        return u.getProtocol().equals("https") && u.getHost().equals("bokajsukriz.github.io") && u.getPort() == -1 && u.getUserInfo() == null && u.getPath().startsWith("/ecg/apk/");
    }
    /** null bei 404. Weiterleitungen werden nie befolgt. */
    private byte[] load(URL u) throws Failed {
        if (!allowed(u)) throw new Failed("abgelehnt", "Die Adresse des Updates ist unerwartet. Es wurde nichts geladen.");
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) u.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "PAISPace"); // die Voreinstellung nennt das Handymodell
            int s = c.getResponseCode();
            if (s == 404) return null;
            if (s != 200) throw new Failed("netz", "GitHub antwortet nicht wie erwartet (HTTP " + s + ").");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            InputStream in = c.getInputStream();
            byte[] buf = new byte[16384];
            for (int n; (n = in.read(buf)) > 0; ) { out.write(buf, 0, n); if (out.size() > MAX_BYTES) throw new Failed("abgelehnt", "Die Datei ist zu groß."); }
            return out.toByteArray();
        } catch (IOException e) { throw new Failed("netz", "GitHub ist nicht erreichbar. Besteht eine Internetverbindung?");
        } finally { if (c != null) c.disconnect(); }
    }
    private static long code(PackageInfo p) { return Build.VERSION.SDK_INT >= 28 ? p.getLongVersionCode() : p.versionCode; }

    /** Beschreibung der neuesten Version { version, notes, sha256 }, wenn sie neuer ist als diese App, sonst null */
    private JSONObject latest() throws Exception {
        if (!test && !a.getPackageName().equals(PACKAGE)) throw new Failed("abgelehnt", "Updates gibt es nur für die endgültige App.");
        byte[] b = load(new URL(base + "paispace.json"));
        if (b == null) return null; // noch nichts bereitgestellt
        JSONObject o;
        try { o = new JSONObject(new String(b, "UTF-8")); } catch (JSONException e) { throw new Failed("netz", "Die Antwort von GitHub ist nicht lesbar."); }
        Matcher m = VERSION.matcher(o.optString("version"));
        if (!m.matches()) return null;
        long v = Long.parseLong(m.group(1)) * 10000 + Long.parseLong(m.group(2)) * 100 + Long.parseLong(m.group(3));
        return v > code(a.getPackageManager().getPackageInfo(a.getPackageName(), 0)) ? o : null;
    }
    synchronized JSONObject check() throws Exception {
        JSONObject o = latest();
        return o == null ? null : new JSONObject().put("version", o.getString("version")).put("notes", o.optString("notes"));
    }
    /** Laden und mit der Prüfsumme aus paispace.json vergleichen */
    synchronized void download() throws Exception {
        file().delete();
        JSONObject o = latest();
        if (o == null) throw new Failed("abgelehnt", "Es gibt keine neuere Version.");
        byte[] b = load(new URL(base + "paispace-" + o.getString("version") + ".apk"));
        if (b == null) throw new Failed("netz", "Die Datei ist bei GitHub nicht zu finden.");
        StringBuilder h = new StringBuilder();
        for (byte x : MessageDigest.getInstance("SHA-256").digest(b)) h.append(String.format("%02x", x));
        if (!h.toString().equals(o.optString("sha256"))) throw new Failed("netz", "Das Update kam nicht vollständig an. Bitte noch einmal versuchen.");
        FileOutputStream out = new FileOutputStream(file());
        try { out.write(b); } finally { out.close(); }
    }

    /** Darf die App überhaupt installieren? Sonst die passende Seite der Einstellungen öffnen. */
    void permitted() throws Failed {
        if (a.getPackageManager().canRequestPackageInstalls()) return;
        a.runOnUiThread(new Runnable() { public void run() {
            try { a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName()))); } catch (ActivityNotFoundException e) { /* dann von Hand */ }
        } });
        throw new Failed("erlaubnis", "Bitte einmal erlauben, dass PAISPace Updates installiert. Danach zurückkommen und noch einmal auf „Installieren“ tippen.");
    }
    @SuppressWarnings("deprecation")
    private static Set<Signature> signers(PackageInfo p) {
        Signature[] s = Build.VERSION.SDK_INT < 28 ? p.signatures : p.signingInfo == null ? null : p.signingInfo.getApkContentsSigners();
        return s == null ? new HashSet<Signature>() : new HashSet<>(Arrays.asList(s));
    }
    @SuppressWarnings("deprecation")
    void verify(File f) throws Exception {
        int flag = Build.VERSION.SDK_INT < 28 ? PackageManager.GET_SIGNATURES : PackageManager.GET_SIGNING_CERTIFICATES;
        PackageManager pm = a.getPackageManager();
        PackageInfo mine = pm.getPackageInfo(a.getPackageName(), flag), p = pm.getPackageArchiveInfo(f.getPath(), flag);
        if (p == null || !a.getPackageName().equals(p.packageName) || signers(mine).isEmpty() || !signers(mine).equals(signers(p))) throw new Failed("abgelehnt", "Diese Datei ist nicht wie PAISPace signiert. Sie wurde nicht installiert.");
        if (code(p) <= code(mine)) throw new Failed("abgelehnt", "Diese Version ist nicht neuer.");
    }
    /** Geladene Datei prüfen und an Android übergeben. Bei Erfolg beendet Android die App; eine Antwort kommt nur, wenn es nicht klappt. */
    void install(final Reply r, boolean ask) throws Exception {
        final File f = file();
        try { verify(f); } catch (Exception e) { f.delete(); throw e; }
        PackageInstaller pi = a.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        sp.setAppPackageName(a.getPackageName());
        if (Build.VERSION.SDK_INT >= 31 && !ask) sp.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED); // ab Android 12 ohne Rückfrage, weil die App sich selbst aktualisiert
        for (PackageInstaller.SessionInfo old : pi.getMySessions()) try { pi.abandonSession(old.getSessionId()); } catch (RuntimeException e) { /* schon weg */ }
        int id = pi.createSession(sp);
        PackageInstaller.Session s = pi.openSession(id);
        try {
            OutputStream out = s.openWrite("app", 0, f.length());
            InputStream in = new FileInputStream(f);
            try { byte[] buf = new byte[65536]; for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n); s.fsync(out); } finally { in.close(); out.close(); }
            String action = a.getPackageName() + ".UPDATE." + id;
            BroadcastReceiver on = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) {
                int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent ask = i.getParcelableExtra(Intent.EXTRA_INTENT);
                    try { a.startActivity(ask); return; } catch (RuntimeException e) { /* unten melden */ }
                }
                try { a.unregisterReceiver(this); } catch (IllegalArgumentException e) { /* schon weg */ }
                f.delete();
                if (st == PackageInstaller.STATUS_SUCCESS) r.ok(null);
                else if (st == PackageInstaller.STATUS_FAILURE_ABORTED) r.fail("AbortError", "Abgebrochen");
                else if (st == PackageInstaller.STATUS_FAILURE_STORAGE) r.fail("abgelehnt", "Der Speicherplatz reicht nicht für das Update.");
                else r.fail("abgelehnt", "Android hat das Update nicht installiert (Fehler " + st + ").");
            } };
            if (Build.VERSION.SDK_INT >= 33) a.registerReceiver(on, new IntentFilter(action), Context.RECEIVER_NOT_EXPORTED); else a.registerReceiver(on, new IntentFilter(action));
            int mutable = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0; // Android trägt das Ergebnis ein
            s.commit(PendingIntent.getBroadcast(a, id, new Intent(action).setPackage(a.getPackageName()), PendingIntent.FLAG_UPDATE_CURRENT | mutable).getIntentSender());
        } catch (Exception e) { s.abandon(); throw e; }
        finally { s.close(); }
    }
}
