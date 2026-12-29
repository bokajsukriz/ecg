package de.ekglogger.test;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.util.Iterator;
import java.util.Map;
import java.util.TreeMap;
import java.util.TreeSet;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Garmin Personal API direkt vom Handy. Der Schlüssel geht nur an TOKEN_PATH, der Zugang nur an BASE, Weiterleitungen werden nie befolgt.
 * Nichts wird gespeichert oder protokolliert. In den Bericht gelangen nur Feldnamen und Datentypen, nie Werte.
 * Pfade wie in Garmins eigenem Client „garmin-connect-personal-api-python“ 1.1.0.
 */
class Garmin {
    static final String BASE = "https://personal.connectapi.garmin.com";
    static final String TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";
    private static final int MAX_BYTES = 20 * 1024 * 1024;

    /** Name und Pfad; {a} = erster, {b} = letzter Tag. Standort, Zyklus und Profil fragt der Test nicht ab. */
    static final String[][] QUERIES = {
        {"Tagesübersicht", "/usersummary-service/v2/dailysummaries?startDate={a}&endDate={b}"},
        {"Schritte", "/usersummary-service/stats/steps/daily/{a}/{b}"},
        {"Stress", "/usersummary-service/stats/stress/daily/{a}/{b}"},
        {"Trinkmenge", "/usersummary-service/stats/hydration/daily/{a}/{b}"},
        {"Schlaf, Übersicht", "/sleep-service/sleep/dailySleepSummariesByDate?startDate={a}&endDate={b}"},
        {"Schlaf, eine Nacht", "/sleep-service/sleep/dailySleep?date={b}"},
        {"HRV, Übersicht", "/hrv-service/hrv/daily/{a}/{b}"},
        {"HRV, eine Nacht", "/hrv-service/hrv/{b}"},
        {"Body Battery", "/wellness-service/wellness/bodyBattery/reports/daily?startDate={a}&endDate={b}"},
        {"Puls, ein Tag", "/wellness-service/wellness/dailyHeartRate?date={b}"},
        {"Sauerstoff, ein Tag", "/wellness-service/wellness/daily/spo2acclimation/{b}"},
        {"VO2max", "/metrics-service/metrics/maxmet/daily/{a}/{b}"},
        {"Fitnessalter", "/fitnessage-service/fitnessage/v2/{b}"},
        {"Pulszonen", "/biometric-service/heartRateZones/v2"},
        {"Gewicht", "/weight-service/weight/range/{a}/{b}?includeAll=true"},
        {"Gewichtsziel", "/goal-service/goal/user/effective/weightgoal/{a}/{b}"},
        {"Ernährung", "/nutrition-service/food/logs/{b}"},
        {"Wellness-Aktivitäten", "/wellnessactivity-service/activity/summary/range/{a}/{b}"},
        {"Aktivitäten", "/activitylist-service/activities/search/activities?start=0&limit=20&startDate={a}&endDate={b}"},
    };

    static class Failed extends Exception { Failed(String text) { super(text); } }
    static class Answer { final int status; final String body; Answer(int s, String b) { status = s; body = b; } }
    interface Progress { void line(String text); }

    private final String base;
    Garmin(String base) { this.base = base; }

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
            c.setRequestProperty("User-Agent", "EKG-Test/1.0"); // die Voreinstellung nennt das Handymodell
            if (method.equals("POST")) { c.setDoOutput(true); c.setFixedLengthStreamingMode(0); c.getOutputStream().close(); }
            int status = c.getResponseCode();
            return new Answer(status, status == 200 ? read(c.getInputStream()) : "");
        } catch (SocketTimeoutException e) {
            throw new Failed("Garmin hat nicht rechtzeitig geantwortet.");
        } catch (IOException e) {
            throw new Failed("Garmin ist nicht erreichbar (" + e.getClass().getSimpleName() + "). Besteht eine Internetverbindung?");
        } finally { if (c != null) c.disconnect(); }
    }
    private static String read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        for (int n; (n = in.read(buf)) > 0; ) { out.write(buf, 0, n); if (out.size() > MAX_BYTES) throw new IOException("zu groß"); }
        in.close();
        return out.toString("UTF-8");
    }

    /** Schlüssel gegen einen Zugang für 24 Stunden tauschen. Bewusst nur ein Versuch: Garmin begrenzt die Zahl der Anmeldungen. */
    String token(String key) throws Failed {
        Answer a = call("POST", TOKEN_PATH, "ApiKey " + key);
        if (a.status == 401 || a.status == 403) throw new Failed("Garmin hat den Schlüssel abgelehnt (HTTP " + a.status + "). Abgelaufen oder unvollständig kopiert?");
        if (a.status == 429) throw new Failed("Zu viele Anmeldungen (HTTP 429). Bitte erst in einigen Stunden wieder versuchen.");
        if (a.status == 500) throw new Failed("Garmin lehnt die Anmeldung über diesen Internetanschluss offenbar ab (HTTP 500). Bitte VPN ausschalten oder einmal zwischen WLAN und Mobilfunk wechseln.");
        if (a.status != 200) throw new Failed("Anmeldung fehlgeschlagen (HTTP " + a.status + ").");
        String t = a.body.trim();
        if (!t.matches("[\\w-]+\\.[\\w-]+\\.[\\w-]+")) throw new Failed("Garmin hat geantwortet, aber nicht mit einem Zugang in der erwarteten Form.");
        return t;
    }

    /** Alle Abfragen nacheinander; liefert den Bericht ohne Werte */
    String test(String key, String from, String to, Progress p) throws Failed {
        p.line("Anmeldung bei Garmin …");
        String token = token(key);
        StringBuilder head = new StringBuilder(), body = new StringBuilder();
        int good = 0;
        for (int i = 0; i < QUERIES.length; i++) {
            String name = QUERIES[i][0], result;
            p.line("Lade " + name + " (" + (i + 1) + " von " + QUERIES.length + ") …");
            Map<String, TreeSet<String>> fields = null;
            Answer a = null;
            try { a = call("GET", QUERIES[i][1].replace("{a}", from).replace("{b}", to), "Bearer " + token); result = null; }
            catch (Failed e) { result = "Fehler: " + e.getMessage(); }
            if (a != null) {
                if (a.status == 204 || a.status == 404 || (a.status == 200 && a.body.trim().isEmpty())) result = "leer";
                else if (a.status != 200) result = "abgelehnt (HTTP " + a.status + ")";
                else try {
                    fields = new TreeMap<>();
                    structure(new JSONTokener(a.body).nextValue(), "", fields);
                    boolean numbers = false;
                    for (TreeSet<String> t : fields.values()) numbers |= t.contains("Zahl");
                    result = numbers ? "Daten da" : "keine Werte";
                    if (numbers) good++;
                } catch (Exception e) { fields = null; result = "Antwort nicht lesbar"; }
            }
            head.append(name).append(": ").append(result).append('\n');
            if (fields != null) {
                body.append("\n## ").append(name).append('\n');
                for (Map.Entry<String, TreeSet<String>> f : fields.entrySet()) body.append(f.getKey().isEmpty() ? "(Wert)" : f.getKey()).append(": ").append(String.join(" | ", f.getValue())).append('\n');
            }
        }
        return "Anmeldung: ok\n" + good + " von " + QUERIES.length + " Abfragen liefern Daten\n\n" + head + body;
    }

    /** Aufbau einer Antwort: Pfad → Datentypen, ohne Werte. Schlüssel, die selbst Daten sind (Datum, Kennung), werden ersetzt. */
    static void structure(Object v, String path, Map<String, TreeSet<String>> out) throws Exception {
        String type;
        if (v instanceof JSONArray) {
            JSONArray a = (JSONArray) v;
            for (int i = 0; i < a.length(); i++) structure(a.get(i), path + "[]", out);
            if (a.length() > 0) return;
            type = "leere Liste";
        } else if (v instanceof JSONObject) {
            JSONObject o = (JSONObject) v;
            for (Iterator<String> it = o.keys(); it.hasNext(); ) {
                String k = it.next();
                structure(o.get(k), (path.isEmpty() ? "" : path + ".") + (k.length() <= 60 && k.matches("[A-Za-z_]+\\d{0,2}") ? k : "<variabel>"), out);
            }
            if (o.length() > 0) return;
            type = "leeres Objekt";
        } else type = v == JSONObject.NULL ? "leer" : v instanceof Number ? "Zahl" : v instanceof Boolean ? "ja/nein" : "Text";
        TreeSet<String> t = out.get(path);
        if (t == null) out.put(path, t = new TreeSet<>());
        t.add(type);
    }
}
