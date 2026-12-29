package de.ekglogger;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;

/** Kleine Geheimnisse, verschlüsselt mit einem Schlüssel aus dem Android-Schlüsselspeicher, der das Handy nie verlässt. */
class Vault {
    private static final String ALIAS = "ekg-tresor";
    static SecretKey forTest; // Robolectric kennt den Schlüsselspeicher nicht
    private final SharedPreferences p;
    Vault(Context c) { p = c.getSharedPreferences("tresor", Context.MODE_PRIVATE); }

    private static SecretKey key() throws Exception {
        if (forTest != null) return forTest;
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        SecretKey k = (SecretKey) ks.getKey(ALIAS, null);
        if (k != null) return k;
        KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        g.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return g.generateKey();
    }
    void put(String name, String value) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key());
        c.updateAAD(name.getBytes("UTF-8"));
        byte[] v = c.doFinal(value.getBytes("UTF-8"));
        if (!p.edit().putString(name, Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(v, Base64.NO_WRAP)).commit()) throw new java.io.IOException("nicht gespeichert");
    }
    boolean has(String name) { return p.contains(name); }
    /** null, wenn nichts da ist oder es sich nicht mehr entschlüsseln lässt */
    String get(String name) {
        String s = p.getString(name, null);
        if (s == null) return null;
        try {
            String[] x = s.split(":");
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(x[0], Base64.NO_WRAP)));
            c.updateAAD(name.getBytes("UTF-8"));
            return new String(c.doFinal(Base64.decode(x[1], Base64.NO_WRAP)), "UTF-8");
        } catch (Exception e) { return null; }
    }
    void clear() { p.edit().clear().commit(); }
}
