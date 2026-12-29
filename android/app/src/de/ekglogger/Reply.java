package de.ekglogger;

/** Antwort auf einen Aufruf aus dem Web-Teil. value: null, Text, Zahl, ja/nein, JSONObject oder JSONArray. Name wie bei DOMException. */
interface Reply {
    void ok(Object value);
    void fail(String name, String message);
}
