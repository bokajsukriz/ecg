package de.ekglogger;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;

/** Reicht Dateien aus dem Teilen-Ordner im Cache nur lesend und nur an die App weiter, die der Nutzer im Teilen-Dialog wählt. */
public class ShareProvider extends ContentProvider {
    static final String AUTHORITY = "de.ekglogger.teilen";
    static File dir(Context c) { return new File(c.getCacheDir(), "teilen"); }
    static Uri uri(File f) { return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(f.getName()).build(); }
    private File file(Uri u) throws FileNotFoundException {
        String n = u.getLastPathSegment();
        File f = new File(dir(getContext()), n == null ? "" : n);
        if (u.getPathSegments().size() != 1 || n.contains("/") || n.startsWith(".") || !f.isFile()) throw new FileNotFoundException();
        return f;
    }
    @Override public boolean onCreate() { return true; }
    @Override public ParcelFileDescriptor openFile(Uri u, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("nur lesen");
        return ParcelFileDescriptor.open(file(u), ParcelFileDescriptor.MODE_READ_ONLY);
    }
    @Override public Cursor query(Uri u, String[] cols, String s, String[] a, String o) {
        try {
            File f = file(u);
            if (cols == null) cols = new String[] {OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE};
            MatrixCursor c = new MatrixCursor(cols);
            Object[] row = new Object[cols.length];
            for (int i = 0; i < cols.length; i++) row[i] = cols[i].equals(OpenableColumns.DISPLAY_NAME) ? f.getName() : cols[i].equals(OpenableColumns.SIZE) ? (Object) f.length() : null;
            c.addRow(row);
            return c;
        } catch (FileNotFoundException e) { return null; }
    }
    @Override public String getType(Uri u) { return Files.type(u.getLastPathSegment()); }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
