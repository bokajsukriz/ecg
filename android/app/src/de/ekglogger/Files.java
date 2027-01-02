package de.ekglogger;

import android.app.Activity;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.util.Base64;
import java.io.*;
import java.util.*;
import java.util.zip.CRC32;
import org.json.*;

/**
 * Backup-Ordner, Speichern unter und Teilen. Der Web-Teil schickt Dateien in Blöcken; sie sammeln sich im privaten Cache und gehen
 * erst vollständig weiter. Zugriff nur auf Ordner, die der Nutzer selbst gewählt hat.
 */
class Files {
    static final int SAVE = 30000; // Kennzahlen ab hier gehören zu „Speichern unter“
    static class Problem extends Exception { final String name; Problem(String name, String message) { super(message); this.name = name; } }
    private static class Out { File file; OutputStream stream; JSONObject target; }

    private final MainActivity act; private final ContentResolver cr;
    private final Map<Integer, Out> outs = new HashMap<>(); private final Map<Integer, InputStream> ins = new HashMap<>();
    private int seq;
    Files(MainActivity act) { this.act = act; cr = act.getContentResolver(); }

    static String type(String name) {
        String n = String.valueOf(name).toLowerCase(Locale.ROOT);
        return n.endsWith(".zip") ? "application/zip" : n.endsWith(".json") ? "application/json" : n.endsWith(".csv") ? "text/csv" : n.endsWith(".html") ? "text/html"
            : n.endsWith(".md") ? "text/markdown" : n.endsWith(".txt") ? "text/plain" : n.endsWith(".png") ? "image/png" : n.endsWith(".pdf") ? "application/pdf" : "application/octet-stream";
    }
    private static String safeName(String n) throws Problem {
        if (n == null || n.isEmpty() || n.length() > 150 || n.startsWith(".") || n.matches("(?s).*[/\\\\\\x00-\\x1f:*?\"<>|].*")) throw new Problem("TypeError", "Ungültiger Dateiname");
        return n;
    }

    /** Beim Neuladen der Seite: angefangene Dateien wegwerfen */
    void reset() {
        for (Out o : outs.values()) { try { o.stream.close(); } catch (IOException e) { /* egal */ } o.file.delete(); }
        for (InputStream i : ins.values()) try { i.close(); } catch (IOException e) { /* egal */ }
        outs.clear(); ins.clear();
        File[] old = new File(act.getCacheDir(), "teil").listFiles();
        if (old != null) for (File f : old) f.delete();
        old = ShareProvider.dir(act).listFiles(); // geteilte Dateien höchstens einen Tag aufheben
        if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 86400000L) f.delete();
    }

    // ---- Schreiben
    int open(JSONObject target) throws Exception {
        safeName(target.getString("name"));
        Out o = new Out();
        File dir = new File(act.getCacheDir(), "teil"); dir.mkdirs();
        o.file = new File(dir, String.valueOf(++seq)); o.stream = new BufferedOutputStream(new FileOutputStream(o.file)); o.target = target;
        outs.put(seq, o);
        return seq;
    }
    void write(int h, String b64) throws Exception { get(h).stream.write(Base64.decode(b64, Base64.DEFAULT)); }
    private Out get(int h) throws Problem { Out o = outs.get(h); if (o == null) throw new Problem("InvalidStateError", "Datei ist nicht offen"); return o; }
    void abort(int h) throws Exception { Out o = outs.remove(h); if (o != null) { o.stream.close(); o.file.delete(); } }
    /** Fertig: in den Ordner legen, zum Teilen bereitlegen oder mit „Speichern unter“ ablegen */
    void close(int h, final Reply r) throws Exception {
        final Out o = get(h);
        outs.remove(h);
        boolean later = false;
        try {
            o.stream.close();
            String kind = o.target.getString("kind"), name = o.target.getString("name");
            if (kind.equals("dir")) { put(tree(o.target.getString("uri")), name, o.file); r.ok(null); }
            else if (kind.equals("share")) {
                File d = ShareProvider.dir(act); d.mkdirs();
                File f = new File(d, name); f.delete();
                if (!o.file.renameTo(f)) throw new IOException("Datei nicht bereit");
                r.ok(null);
            } else if (kind.equals("save")) {
                later = true;
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type(name)).putExtra(Intent.EXTRA_TITLE, name);
                act.forResult(i, new MainActivity.Result() { public void on(int code, final Intent data) {
                    act.files(r, new MainActivity.Job() { public void run() throws Exception {
                        try {
                            if (data == null || data.getData() == null) throw new Problem("AbortError", "Abgebrochen");
                            try { copy(o.file, data.getData(), "wt"); } catch (Exception e) { // keine halbe Datei liegen lassen, die wie ein Backup aussieht
                                try { DocumentsContract.deleteDocument(cr, data.getData()); } catch (Exception x) { /* egal */ }
                                throw e;
                            }
                            r.ok(null);
                        } finally { o.file.delete(); }
                    } });
                } }, SAVE);
            } else throw new Problem("TypeError", "Unbekanntes Ziel");
        } finally { if (!later) o.file.delete(); }
    }
    void share(JSONArray names, String title, String text) throws Exception {
        ArrayList<Uri> uris = new ArrayList<>();
        String type = null;
        for (int i = 0; names != null && i < names.length(); i++) {
            File f = new File(ShareProvider.dir(act), safeName(names.getString(i)));
            if (!f.isFile()) throw new Problem("NotFoundError", "Datei fehlt");
            uris.add(ShareProvider.uri(act, f));
            type = type == null || type.equals(type(f.getName())) ? type(f.getName()) : "*/*";
        }
        final Intent i = new Intent(uris.size() > 1 ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND).setType(type == null ? "text/plain" : type);
        if (title != null) i.putExtra(Intent.EXTRA_SUBJECT, title);
        if (text != null) i.putExtra(Intent.EXTRA_TEXT, text);
        if (uris.size() == 1) i.putExtra(Intent.EXTRA_STREAM, uris.get(0)); else if (uris.size() > 1) i.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
        if (!uris.isEmpty()) {
            ClipData c = ClipData.newRawUri(null, uris.get(0));
            for (Uri u : uris.subList(1, uris.size())) c.addItem(new ClipData.Item(u));
            i.setClipData(c); i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        }
        act.runOnUiThread(new Runnable() { public void run() { act.startActivity(Intent.createChooser(i, null)); } });
    }

    /** Angelegt, aber nie beschrieben: wieder entfernen. Eine vorhandene Datei mit Inhalt bleibt. */
    void dropEmpty(Uri u) {
        try (Cursor c = cr.query(u, new String[] {Document.COLUMN_SIZE}, null, null, null)) { if (c == null || !c.moveToFirst() || c.isNull(0) || c.getLong(0) != 0) return; } catch (RuntimeException e) { return; }
        try { DocumentsContract.deleteDocument(cr, u); } catch (Exception e) { /* egal */ }
    }

    // ---- Ordner
    /** start: Ordner, mit dem die Auswahl beginnt, oder null */
    void pick(String start, final Reply r) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if (start != null) i.putExtra("android.provider.extra.INITIAL_URI", Uri.parse(start));
        act.forResult(i, new MainActivity.Result() { public void on(int code, final Intent data) {
            act.files(r, new MainActivity.Job() { public void run() throws Exception {
                Uri u = data == null ? null : data.getData();
                if (u == null) throw new Problem("AbortError", "Kein Ordner gewählt");
                cr.takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                String name = "Ordner";
                try (Cursor c = cr.query(root(u), new String[] {Document.COLUMN_DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) name = c.getString(0); }
                r.ok(new JSONObject().put("uri", u.toString()).put("name", name));
            } });
        } });
    }
    boolean granted(String uri) {
        for (UriPermission p : cr.getPersistedUriPermissions()) if (p.getUri().toString().equals(uri) && p.isWritePermission() && p.isReadPermission()) return true;
        return false;
    }
    private Uri tree(String uri) throws Problem { if (!granted(uri)) throw new Problem("NotAllowedError", "Kein Zugriff auf den Ordner"); return Uri.parse(uri); }
    private static Uri root(Uri tree) { return DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)); }
    /** Datei im Ordner suchen → { Adresse, Größe, geändert } oder null */
    private Object[] find(Uri tree, String name) {
        Uri kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        try (Cursor c = cr.query(kids, new String[] {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED}, null, null, null)) {
            while (c != null && c.moveToNext()) if (name.equals(c.getString(1))) return new Object[] {DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0)), c.getLong(2), c.getLong(3)};
        }
        return null;
    }
    /** Wie find. Liegt nur noch die vorläufige Fassung da, ist sie vollständig (die alte Datei geht erst danach weg) und bekommt ihren richtigen Namen. */
    private Object[] have(Uri tree, String name) {
        Object[] f = find(tree, name), rest = f == null ? find(tree, TMP + name) : null;
        if (rest == null) return f;
        try { DocumentsContract.renameDocument(cr, (Uri) rest[0], name); } catch (Exception e) { /* kann nicht jeder Speicherort */ }
        return find(tree, name);
    }
    /** Reste früherer Versuche: neu_x.zip, auch neu_x (1).zip, außer keep */
    private void clear(Uri tree, String name, Uri keep) {
        int dot = name.lastIndexOf('.'); String pre = TMP + (dot < 0 ? name : name.substring(0, dot)), id = DocumentsContract.getDocumentId(keep);
        List<Uri> gone = new ArrayList<>();
        try (Cursor c = cr.query(DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree)), new String[] {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME}, null, null, null)) {
            while (c != null && c.moveToNext()) { String n = String.valueOf(c.getString(1)); if ((n.equals(TMP + name) || n.startsWith(pre + " (")) && !c.getString(0).equals(id)) gone.add(DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0))); }
        }
        for (Uri u : gone) try { DocumentsContract.deleteDocument(cr, u); } catch (Exception e) { /* beim nächsten Mal */ }
    }
    private static final String TMP = "neu_";
    /** Erst unter vorläufigem Namen vollständig schreiben und zurücklesen, dann die alte Datei ersetzen: Ein Abbruch kostet nie das letzte Backup. */
    private void put(Uri tree, String name, File src) throws Exception {
        String tmp = TMP + name;
        Object[] old = have(tree, name);
        Uri fresh = DocumentsContract.createDocument(cr, root(tree), type(name), old == null ? name : tmp);
        if (fresh == null) throw new Problem("NoModificationAllowedError", "Datei lässt sich nicht anlegen");
        try { copy(src, fresh, "w"); } catch (Exception e) { try { DocumentsContract.deleteDocument(cr, fresh); } catch (Exception x) { /* egal */ } throw e; }
        clear(tree, name, fresh); // erst jetzt: bis hierher könnte ein Rest das einzige Backup sein
        if (old == null) return;
        DocumentsContract.deleteDocument(cr, (Uri) old[0]);
        try { if (DocumentsContract.renameDocument(cr, fresh, name) != null || find(tree, name) != null) return; } catch (Exception e) { /* kann nicht jeder Speicherort */ }
        Uri again = DocumentsContract.createDocument(cr, root(tree), type(name), name);
        if (again == null) throw new Problem("NoModificationAllowedError", "Backup liegt als " + tmp + " im Ordner");
        copy(src, again, "w");
        DocumentsContract.deleteDocument(cr, fresh);
    }
    private void copy(File src, Uri to, String mode) throws Exception {
        CRC32 a = new CRC32(), b = new CRC32();
        try (InputStream in = new FileInputStream(src); OutputStream out = cr.openOutputStream(to, mode)) { pump(in, out, a); }
        try (InputStream in = cr.openInputStream(to)) { pump(in, null, b); }
        if (a.getValue() != b.getValue()) throw new Problem("DataError", "Die geschriebene Datei ist unvollständig");
    }
    private static void pump(InputStream in, OutputStream out, CRC32 crc) throws IOException {
        if (in == null) throw new IOException("Datei nicht lesbar");
        byte[] buf = new byte[65536];
        for (int n; (n = in.read(buf)) > 0; ) { crc.update(buf, 0, n); if (out != null) out.write(buf, 0, n); }
    }
    boolean exists(String uri, String name) throws Exception { return have(tree(uri), safeName(name)) != null; }
    /** { size, lastModified } ohne die Datei zu lesen; null, wenn es sie nicht gibt */
    JSONObject info(String uri, String name) throws Exception { Object[] f = have(tree(uri), safeName(name)); return f == null ? null : new JSONObject().put("size", f[1]).put("lastModified", f[2]); }
    void remove(String uri, String name) throws Exception {
        Object[] f = find(tree(uri), safeName(name));
        if (f == null) throw new Problem("NotFoundError", "Datei nicht gefunden");
        DocumentsContract.deleteDocument(cr, (Uri) f[0]);
    }

    // ---- Lesen
    JSONObject read(String uri, String name) throws Exception {
        Object[] f = have(tree(uri), safeName(name));
        if (f == null) throw new Problem("NotFoundError", "Datei nicht gefunden");
        ins.put(++seq, new BufferedInputStream(cr.openInputStream((Uri) f[0])));
        return new JSONObject().put("h", seq).put("lastModified", f[2]).put("type", type(name));
    }
    /** Nächster Block als Base64, leer am Ende */
    String next(int h) throws Exception {
        InputStream in = ins.get(h);
        if (in == null) throw new Problem("InvalidStateError", "Datei ist nicht offen");
        byte[] buf = new byte[768 * 1024];
        int n = 0;
        for (int k; n < buf.length && (k = in.read(buf, n, buf.length - n)) > 0; ) n += k;
        if (n == 0) { in.close(); ins.remove(h); return ""; }
        return Base64.encodeToString(buf, 0, n, Base64.NO_WRAP);
    }
}
