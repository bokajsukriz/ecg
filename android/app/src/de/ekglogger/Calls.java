package de.ekglogger;

import android.content.Context;
import android.database.Cursor;
import android.provider.CallLog;
import org.json.*;

/**
 * Telefonate aus der Anrufliste, die Android ohnehin führt: nur Beginn und Dauer geführter Gespräche. Nummern und Namen werden gar nicht erst abgefragt.
 * Hier wird nichts gespeichert oder verschickt.
 */
class Calls {
    static final String PERMISSION = android.Manifest.permission.READ_CALL_LOG;
    /** [[Beginn in ms, Dauer in s], …], ältestes zuerst: an- und abgehende Gespräche ab min Sekunden, keine verpassten oder abgelehnten */
    static JSONArray get(Context c, long min) throws JSONException {
        JSONArray out = new JSONArray();
        Cursor q = c.getContentResolver().query(CallLog.Calls.CONTENT_URI, new String[] {CallLog.Calls.DATE, CallLog.Calls.DURATION},
            CallLog.Calls.TYPE + " IN (" + CallLog.Calls.INCOMING_TYPE + "," + CallLog.Calls.OUTGOING_TYPE + ") AND " + CallLog.Calls.DURATION + " >= " + min, null, CallLog.Calls.DATE + " ASC");
        if (q == null) return out;
        try { while (q.moveToNext()) out.put(new JSONArray().put(q.getLong(0)).put(q.getLong(1))); } finally { q.close(); }
        return out;
    }
}
