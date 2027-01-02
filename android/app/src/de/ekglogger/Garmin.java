package de.ekglogger;

import java.io.*;
import java.net.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.regex.Pattern;
import org.json.*;

/**
 * Garmin Personal API direkt vom Handy. Der Schlüssel liegt verschlüsselt im Tresor und geht nur an TOKEN_PATH, der Zugang (24 h) nur an BASE;
 * Weiterleitungen werden nie befolgt. Der Web-Teil sieht weder Schlüssel noch Zugang, nennt nur den Namen einer Abfrage und bekommt
 * die Antwort ohne Angaben zu Konto und Ort. Pfade wie in Garmins eigenem Client „garmin-connect-personal-api-python“ 1.1.0.
 */
class Garmin {
    static final String BASE = "https://personal.connectapi.garmin.com";
    static final String TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";
    private static final int MAX_BYTES = 20 * 1024 * 1024, MAX_DAYS = 28;
    private static final long TOKEN_MS = 23 * 3600000L, LOGIN_PAUSE_MS = 15 * 60000L;

    /** Name → Pfad; {a} = erster, {b} = letzter Tag */
    static final Map<String, String> QUERIES = new LinkedHashMap<>();
    static {
        String[] q = {
            "tage", "/usersummary-service/v2/dailysummaries?startDate={a}&endDate={b}",
            "schritte", "/usersummary-service/stats/steps/daily/{a}/{b}",
            "stress", "/usersummary-service/stats/stress/daily/{a}/{b}",
            "trinken", "/usersummary-service/stats/hydration/daily/{a}/{b}",
            "schlaf", "/sleep-service/sleep/dailySleepSummariesByDate?startDate={a}&endDate={b}",
            "schlaf-nacht", "/sleep-service/sleep/dailySleep?date={b}",
            "hrv", "/hrv-service/hrv/daily/{a}/{b}",
            "hrv-nacht", "/hrv-service/hrv/{b}",
            "body-battery", "/wellness-service/wellness/bodyBattery/reports/daily?startDate={a}&endDate={b}",
            "puls-tag", "/wellness-service/wellness/dailyHeartRate?date={b}",
            "spo2-tag", "/wellness-service/wellness/daily/spo2acclimation/{b}",
            "vo2max", "/metrics-service/metrics/maxmet/daily/{a}/{b}",
            "fitnessalter", "/fitnessage-service/fitnessage/v2/{b}",
            "pulszonen", "/biometric-service/heartRateZones/v2",
            "gewicht", "/weight-service/weight/range/{a}/{b}?includeAll=true",
            "gewichtsziel", "/goal-service/goal/user/effective/weightgoal/{a}/{b}",
            "ernaehrung", "/nutrition-service/food/logs/{b}",
            "wellness", "/wellnessactivity-service/activity/summary/range/{a}/{b}",
            "aktivitaeten", "/activitylist-service/activities/search/activities?start=0&limit=200&startDate={a}&endDate={b}",
        };
        for (int i = 0; i < q.length; i += 2) QUERIES.put(q[i], q[i + 1]);
    }
    /** Nie weitergeben: Angaben zum Konto und zum Ort (Garmin setzt den Ort auch in den Namen der Aktivität) */
    private static final Pattern PRIVATE = Pattern.compile("^owner|profile|displayName|fullName|userName|email|^user(Id|Uuid)$|latitude|longitude|polyline|location"
        + "|^(start|end|min|max)?(lat|lon|lng)$|^activityName$|^description$|image|^(city|country)", Pattern.CASE_INSENSITIVE);

    static class Failed extends Exception { final String code; Failed(String code, String text) { super(text); this.code = code; } }
    private static class Answer { final int status; final String body; Answer(int s, String b) { status = s; body = b; } }

    private static final Object LOGIN = new Object(); // App und PulseJob haben je ein eigenes Objekt, sollen sich aber nicht doppelt anmelden
    private final String base; private final Vault vault;
    Garmin(String base, Vault vault) { this.base = base; this.vault = vault; }

    private Answer call(String method, String path, String auth) throws Failed {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(base + path).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            c.setRequestMethod(method);
            c.setRequestProperty("Authorization", auth);
            c.setRequestProperty("Accept", method.equals("POST") ? "*/*" : "application/json");
            c.setRequestProperty("User-Agent", "PAISPace"); // die Voreinstellung nennt das Handymodell
            if (method.equals("POST")) { c.setDoOutput(true); c.setFixedLengthStreamingMode(0); c.getOutputStream().close(); }
            int status = c.getResponseCode();
            return new Answer(status, status == 200 ? read(c.getInputStream()) : "");
        } catch (SocketTimeoutException e) {
            throw new Failed("netz", "Garmin hat nicht rechtzeitig geantwortet.");
        } catch (IOException e) {
            throw new Failed("netz", "Garmin ist nicht erreichbar. Besteht eine Internetverbindung?");
        } finally { if (c != null) c.disconnect(); }
    }
    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) { out.write(buf, 0, n); if (out.size() > MAX_BYTES) throw new IOException("zu groß"); }
        in.close();
        return out.toString("UTF-8");
    }

    /** Ohne Sperre: liest nur, was auf dem Handy liegt, und wartet nicht auf eine laufende Abfrage */
    JSONObject status() throws JSONException {
        String at = vault.get("seit");
        return new JSONObject().put("key", vault.has("schluessel")).put("since", at == null ? JSONObject.NULL : Long.parseLong(at));
    }
    /** Neuen Schlüssel prüfen und erst speichern, wenn Garmin ihn annimmt */
    synchronized void setKey(String key) throws Exception {
        String k = key.trim();
        if (k.isEmpty() || k.length() > 4000 || !k.matches("[\\x21-\\x7e]+")) throw new Failed("schluessel", "Das ist kein vollständiger Schlüssel.");
        synchronized (LOGIN) {
            String t = login(k);
            vault.put("schluessel", k); vault.put("seit", String.valueOf(System.currentTimeMillis()));
            saveToken(t);
        }
    }
    synchronized void forget() { synchronized (LOGIN) { vault.clear(); } }

    private void saveToken(String t) throws Exception { vault.put("zugang", (System.currentTimeMillis() + TOKEN_MS) + " " + t); }
    /** Schlüssel gegen einen Zugang tauschen. Nur ein Versuch: Garmin begrenzt die Zahl der Anmeldungen. */
    private String login(String key) throws Failed {
        Answer a = call("POST", TOKEN_PATH, "ApiKey " + key);
        if (a.status == 401 || a.status == 403) throw new Failed("schluessel", "Garmin hat den Schlüssel abgelehnt. Abgelaufen oder unvollständig kopiert?");
        if (a.status == 429) throw new Failed("pause", "Zu viele Anmeldungen bei Garmin. Bitte erst in einigen Stunden wieder versuchen.");
        if (a.status == 500) throw new Failed("pause", "Garmin lehnt die Anmeldung über diesen Internetanschluss offenbar ab. Bitte VPN ausschalten oder zwischen WLAN und Mobilfunk wechseln.");
        String t = a.body.trim();
        if (a.status != 200 || !t.matches("[\\w-]+\\.[\\w-]+\\.[\\w-]+")) throw new Failed("pause", "Die Anmeldung bei Garmin ist fehlgeschlagen (HTTP " + a.status + ").");
        return t;
    }
    private String token(boolean fresh) throws Exception { synchronized (LOGIN) { return access(fresh); } }
    private String access(boolean fresh) throws Exception {
        long now = System.currentTimeMillis();
        String s = fresh ? null : vault.get("zugang");
        if (s != null) { int i = s.indexOf(' '); long end = Long.parseLong(s.substring(0, i)); if (end > now && end <= now + TOKEN_MS) return s.substring(i + 1); }
        String key = vault.get("schluessel");
        if (key == null && vault.has("schluessel")) throw new Failed("netz", "Der gespeicherte Garmin-Schlüssel ist gerade nicht lesbar. Bleibt das so, bitte neu eingeben."); // der Schlüsselspeicher von Android hakt manchmal kurz
        if (key == null) throw new Failed("schluessel", "Es ist kein Garmin-Schlüssel gespeichert.");
        String last = vault.get("fehlversuch"); // übersteht einen Neustart, damit auch dann keine Anmeldeschleife entsteht
        long ago = last == null ? Long.MAX_VALUE : now - Long.parseLong(last);
        if (ago >= 0 && ago < LOGIN_PAUSE_MS) throw new Failed("pause", "Die letzte Anmeldung bei Garmin ist fehlgeschlagen. Nächster Versuch in " + (1 + (LOGIN_PAUSE_MS - ago) / 60000) + " Minuten.");
        try { String t = login(key); saveToken(t); return t; }
        catch (Failed e) { if (!e.code.equals("netz")) vault.put("fehlversuch", String.valueOf(now)); throw e; }
    }

    private static long day(String s) throws Failed {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        f.setTimeZone(TimeZone.getTimeZone("UTC")); f.setLenient(false);
        try { if (s != null && s.matches("20\\d\\d-\\d\\d-\\d\\d")) return f.parse(s).getTime() / 86400000L; } catch (java.text.ParseException e) { /* unten */ }
        throw new Failed("abfrage", "Ungültiges Datum");
    }
    /** Eine Abfrage aus QUERIES; Antwort als JSON-Text oder null, wenn Garmin nichts hat */
    synchronized String get(String name, String from, String to) throws Exception {
        String path = QUERIES.get(name);
        long n = day(to) - day(from);
        if (path == null || n < 0 || n >= MAX_DAYS) throw new Failed("abfrage", "Unbekannte Abfrage");
        path = path.replace("{a}", from).replace("{b}", to);
        Answer a = call("GET", path, "Bearer " + token(false));
        if (a.status == 401) a = call("GET", path, "Bearer " + token(true)); // Zugang vorzeitig ungültig: einmal neu anmelden
        if (a.status == 401) { vault.put("fehlversuch", String.valueOf(System.currentTimeMillis())); throw new Failed("pause", "Garmin nimmt den Zugang nicht an."); }
        if (a.status == 429) throw new Failed("grenze", "Garmin erlaubt heute keine weiteren Abfragen. Morgen geht es von selbst weiter.");
        if (a.status == 204 || a.status == 404 || (a.status == 200 && a.body.trim().isEmpty())) return null;
        if (a.status != 200) throw new Failed("abgelehnt", "Garmin hat die Abfrage „" + name + "“ abgelehnt (HTTP " + a.status + ").");
        try {
            Object v = new JSONTokener(a.body).nextValue();
            if (!(v instanceof JSONObject) && !(v instanceof JSONArray)) return null;
            clean(v);
            return v.toString();
        } catch (JSONException e) { throw new Failed("abgelehnt", "Garmins Antwort auf „" + name + "“ ist nicht lesbar."); }
    }
    /**
     * Welche Verläufe über den Tag gibt Garmin heraus? Bericht ohne Messwerte: HTTP-Status, Zahl der Punkte, typischer Abstand, Zahl leerer oder
     * negativer Werte. Die unteren drei Pfade stehen nicht in Garmins eigenem Client; ob die Personal API sie freigibt, soll der Test zeigen.
     */
    synchronized String probe(String d) throws Exception {
        day(d);
        String[][] q = {{"Puls", QUERIES.get("puls-tag")}, {"Body Battery", QUERIES.get("body-battery")}, {"HRV der Nacht", QUERIES.get("hrv-nacht")}, {"Stress über den Tag", "/wellness-service/wellness/dailyStress/{b}"},
            {"Body-Battery-Ereignisse", "/wellness-service/wellness/bodyBattery/events/{b}"}, {"Tagesdatei", "/download-service/files/wellness/{b}"}};
        String t = token(false);
        StringBuilder out = new StringBuilder("Verläufe über den Tag, Test 1\n");
        for (String[] x : q) {
            Answer a = call("GET", x[1].replace("{a}", d).replace("{b}", d), "Bearer " + t);
            out.append(x[0]).append(": HTTP ").append(a.status);
            if (a.status == 429) { out.append(" (Tagesgrenze, Test beendet)\n"); break; }
            if (a.status == 200) {
                StringBuilder s = new StringBuilder();
                try { series(new JSONTokener(a.body).nextValue(), "", s); } catch (JSONException e) { /* keine Textantwort */ }
                out.append(", ").append(a.body.length() / 1024).append(" kB").append(s.length() == 0 ? ", keine Reihe" : s.toString());
            }
            out.append('\n');
            Thread.sleep(400);
        }
        return out.toString();
    }
    private static void series(Object v, String path, StringBuilder out) throws JSONException {
        if (v instanceof JSONObject) { JSONObject o = (JSONObject) v; for (Iterator<String> it = o.keys(); it.hasNext(); ) { String k = it.next(); series(o.get(k), k, out); } }
        if (!(v instanceof JSONArray)) return;
        JSONArray a = (JSONArray) v;
        if (a.length() < 10) { for (int i = 0; i < a.length(); i++) if (!(a.get(i) instanceof JSONArray)) series(a.get(i), path, out); return; }
        int bad = 0; List<Long> gaps = new ArrayList<>(); long last = 0;
        for (int i = 0; i < a.length(); i++) {
            Object p = a.get(i);
            if (!(p instanceof JSONArray)) continue;
            JSONArray r = (JSONArray) p;
            boolean ok = r.length() > 1;
            for (int k = 1; k < r.length(); k++) if (r.isNull(k) || r.get(k) instanceof Number && r.getDouble(k) < 0) ok = false;
            if (!ok) bad++;
            long t = r.optLong(0);
            if (t > 100000000000L) { if (last > 0) gaps.add((t - last) / 1000); last = t; }
        }
        Collections.sort(gaps);
        out.append("\n  ").append(path).append(": ").append(a.length()).append(" Punkte");
        if (!gaps.isEmpty()) out.append(", Abstand meist ").append(gaps.get(gaps.size() / 2)).append(" s, leer oder negativ ").append(bad);
    }
    static void clean(Object v) throws JSONException {
        if (v instanceof JSONArray) { JSONArray a = (JSONArray) v; for (int i = 0; i < a.length(); i++) clean(a.get(i)); }
        else if (v instanceof JSONObject) {
            JSONObject o = (JSONObject) v;
            for (Iterator<String> it = o.keys(); it.hasNext(); ) { String k = it.next(); if (PRIVATE.matcher(k).find()) it.remove(); else clean(o.get(k)); }
        }
    }
}
