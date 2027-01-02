package de.ekglogger;

import android.content.Context;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.*;
import android.widget.*;

/** Warnung über den ganzen Bildschirm. Sie geht nur mit dem Knopf weg, nicht mit „Zurück“ oder „Start“. Braucht „Über anderen Apps einblenden“. */
class PauseView extends ScrollView {
    /** So lange nimmt der Knopf nichts an: Sonst tippt man sie beim Schreiben oder Spielen versehentlich weg. Einmal je Warnung; es zählt das Loslassen, und der Knopf wird solange sichtbar kräftiger. */
    static final long HOLD = 500;
    final TextView title; final Button ok;
    private final WindowManager w; final long ready;

    static boolean allowed(Context c) { return Settings.canDrawOverlays(c); }

    /** ready: ab wann (uptimeMillis) der Knopf etwas annimmt */
    PauseView(Context c, long ready, final Runnable done) {
        super(c); this.ready = ready;
        w = (WindowManager) c.getSystemService(Context.WINDOW_SERVICE);
        boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES; // Farben wie in docs/style.css
        int text = dark ? 0xfff7ecf9 : 0xff3a1b45, d = Math.round(getResources().getDisplayMetrics().density);
        setFillViewport(true); setBackgroundColor(dark ? 0xff2b1b35 : 0xffffd569);
        LinearLayout box = new LinearLayout(c); box.setOrientation(LinearLayout.VERTICAL); box.setGravity(Gravity.CENTER); box.setPadding(32 * d, 56 * d, 32 * d, 56 * d);
        title = line(c, 32, text); title.setTypeface(Typeface.DEFAULT_BOLD);
        TextView more = line(c, 20, text); more.setText("Leg es jetzt am besten weg und mach eine Pause.\n\nNach 5 Minuten zählt es neu."); more.setPadding(0, 20 * d, 0, 40 * d);
        ok = new Button(c); ok.setText("Verstanden"); ok.setAllCaps(false); ok.setTextSize(20); ok.setTypeface(Typeface.DEFAULT_BOLD); ok.setTextColor(dark ? 0xff2a1433 : 0xff3a1b45); ok.setPadding(40 * d, 16 * d, 40 * d, 16 * d); ok.setStateListAnimator(null);
        GradientDrawable g = new GradientDrawable(); g.setColor(dark ? 0xffff9a63 : 0xffff8a4c); g.setCornerRadius(32 * d); ok.setBackground(g);
        ok.setOnClickListener(new OnClickListener() { public void onClick(View v) { if (SystemClock.uptimeMillis() >= PauseView.this.ready) done.run(); } });
        box.addView(title); box.addView(more); box.addView(ok, new LinearLayout.LayoutParams(-2, -2));
        addView(box, new LayoutParams(-1, -2));
        if (Build.VERSION.SDK_INT >= 28) setAccessibilityPaneTitle("Warnung: lange am Handy");
    }
    private static TextView line(Context c, int size, int color) { TextView t = new TextView(c); t.setTextSize(size); t.setTextColor(color); t.setGravity(Gravity.CENTER); return t; }
    void minutes(long min) { title.setText(min + " Minuten am Handy"); }

    void show() {
        WindowManager.LayoutParams p = new WindowManager.LayoutParams(-1, -1, WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS, PixelFormat.OPAQUE);
        p.setTitle("PAISPace Warnung");
        if (Build.VERSION.SDK_INT >= 28) p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        w.addView(this, p);
        long wait = ready - SystemClock.uptimeMillis();
        if (wait > 0) { ok.setAlpha(0.3f); ok.animate().alpha(1).setDuration(wait); }
    }
    void hide() { w.removeViewImmediate(this); }
    /** „Zurück“ schließt sie nicht */
    @Override public boolean dispatchKeyEvent(KeyEvent e) { return e.getKeyCode() == KeyEvent.KEYCODE_BACK || super.dispatchKeyEvent(e); }
}
