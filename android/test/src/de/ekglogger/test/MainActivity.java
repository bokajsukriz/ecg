package de.ekglogger.test;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothManager;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

/** Test-App: prüft den Garmin-Abruf direkt vom Handy und den Polar-Gurt. Speichert nichts; der Bericht enthält keine Messwerte. */
public class MainActivity extends Activity {
    static final String KEY_PAGE = "https://connect.garmin.com/app/settings/personalApiToken";
    static String garminBase = Garmin.BASE;
    EditText key; TextView garminStatus, strapStatus, report; Button garminGo, strapGo;
    private String garminReport = "Garmin-Test: noch nicht gelaufen\n", strapReport = "Gurt-Test: noch nicht gelaufen\n";
    private Strap strap;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        // Kein Screenshot, keine Vorschau in der App-Übersicht: Der Schlüssel könnte sichtbar sein
        getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        int p = dp(20);
        l.setPadding(p, p, p, p);
        text(l, "EKG-Test", 24);
        text(l, "Prüft, ob Garmin-Abruf und Gurt in einer eigenen Android-App funktionieren. Die App speichert nichts. Deine EKG-App und ihre Messungen bleiben unberührt.", 15);

        text(l, "1. Garmin", 20);
        text(l, "Der Schlüssel geht verschlüsselt direkt an Garmin und wird nach dem Test verworfen.", 15);
        button(l, "Schlüssel bei Garmin erstellen").setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(KEY_PAGE))); } catch (ActivityNotFoundException e) { garminStatus.setText("Kein Browser gefunden."); }
        } });
        key = new EditText(this);
        key.setHint("Persönlicher Garmin-Schlüssel");
        key.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        key.setImeOptions(EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING | EditorInfo.IME_ACTION_DONE);
        key.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        key.setSaveEnabled(false);
        l.addView(key);
        garminGo = button(l, "Garmin testen");
        garminStatus = text(l, "", 15);
        garminGo.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { testGarmin(); } });

        text(l, "2. Gurt", 20);
        text(l, "Polar-Gurt anlegen, EKG-App und Elite HRV ganz schließen. Der Test dauert eine Minute, die App bitte offen lassen.", 15);
        strapGo = button(l, "Gurt testen");
        strapStatus = text(l, "", 15);
        strapGo.setOnClickListener(new View.OnClickListener() { public void onClick(View v) { testStrap(); } });

        text(l, "3. Bericht", 20);
        text(l, "Enthält Feldnamen und Zählwerte, keine Messwerte und keinen Schlüssel.", 15);
        button(l, "Bericht kopieren").setOnClickListener(new View.OnClickListener() { public void onClick(View v) {
            ((ClipboardManager) getSystemService(CLIPBOARD_SERVICE)).setPrimaryClip(ClipData.newPlainText("EKG-Test", report.getText()));
            Toast.makeText(MainActivity.this, "Bericht kopiert", Toast.LENGTH_SHORT).show();
        } });
        report = text(l, "", 13);
        report.setTextIsSelectable(true);
        showReport();
        ScrollView s = new ScrollView(this);
        s.setFitsSystemWindows(true);
        s.addView(l);
        setContentView(s);
    }
    private int dp(int v) { return Math.round(v * getResources().getDisplayMetrics().density); }
    private TextView text(LinearLayout l, String s, int size) {
        TextView t = new TextView(this);
        t.setText(s); t.setTextSize(size); t.setPadding(0, dp(size > 18 ? 18 : 6), 0, dp(4));
        l.addView(t);
        return t;
    }
    private Button button(LinearLayout l, String s) { Button b = new Button(this); b.setText(s); b.setAllCaps(false); l.addView(b); return b; }
    private void showReport() {
        report.setText("# EKG-Test 1.0, Android " + Build.VERSION.RELEASE + "\n\n" + garminReport + "\n" + strapReport);
    }

    void testGarmin() {
        final String k = key.getText().toString().trim();
        if (k.isEmpty()) { garminStatus.setText("Bitte zuerst den Schlüssel einfügen."); return; }
        if (!k.matches("[\\x21-\\x7e]+")) { garminStatus.setText("Der Schlüssel enthält Leerzeichen oder Sonderzeichen. Bitte neu kopieren."); return; }
        key.setText("");
        garminGo.setEnabled(false);
        // 7 Tage bis gestern: gestern ist sicher vollständig übertragen
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        Calendar c = Calendar.getInstance();
        c.add(Calendar.DAY_OF_MONTH, -1);
        final String to = f.format(c.getTime());
        c.add(Calendar.DAY_OF_MONTH, -6);
        final String from = f.format(c.getTime());
        new Thread(new Runnable() { public void run() {
            String r, s;
            try {
                r = "Garmin-Test\n" + new Garmin(garminBase).test(k, from, to, new Garmin.Progress() { public void line(final String t) { runOnUiThread(new Runnable() { public void run() { garminStatus.setText(t); } }); } });
                s = "Fertig: Garmin antwortet direkt. Das Ergebnis steht unten im Bericht.";
            } catch (Garmin.Failed e) { s = e.getMessage(); r = "Garmin-Test: " + s + "\n"; }
            catch (RuntimeException e) { s = "Unerwarteter Fehler (" + e.getClass().getSimpleName() + ")."; r = "Garmin-Test: " + s + "\n"; }
            final String rr = r, ss = s;
            runOnUiThread(new Runnable() { public void run() { garminReport = rr; garminStatus.setText(ss); garminGo.setEnabled(true); showReport(); } });
        } }).start();
    }

    private String[] rights() {
        return Build.VERSION.SDK_INT >= 31 ? new String[] {Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT} : new String[] {Manifest.permission.ACCESS_FINE_LOCATION};
    }
    private boolean allowed() { for (String r : rights()) if (checkSelfPermission(r) != PackageManager.PERMISSION_GRANTED) return false; return true; }
    void testStrap() {
        if (!allowed()) { requestPermissions(rights(), 1); return; }
        BluetoothManager m = (BluetoothManager) getSystemService(BLUETOOTH_SERVICE);
        BluetoothAdapter a = m == null ? null : m.getAdapter();
        if (a == null || !a.isEnabled()) { strapStatus.setText("Bitte Bluetooth einschalten."); return; }
        strapGo.setEnabled(false);
        strap = new Strap(getApplicationContext(), a, new Strap.Listener() {
            public void status(String t) { strapStatus.setText(t); }
            public void done(String r) { strapReport = r; strapStatus.setText(r.trim()); strapGo.setEnabled(true); strap = null; showReport(); }
        });
        strap.start();
    }
    @Override public void onRequestPermissionsResult(int code, String[] p, int[] r) {
        if (allowed()) testStrap(); else strapStatus.setText("Ohne die Erlaubnis für Geräte in der Nähe lässt sich der Gurt nicht testen.");
    }
    @Override protected void onDestroy() { if (strap != null) strap.cancel(); super.onDestroy(); }
}
