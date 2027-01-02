package de.lebensordner.app;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup.LayoutParams;
import android.view.WindowManager;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.TextView;
import androidx.activity.OnBackPressedCallback;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

/**
 * App-Sperre: verdeckt die Oberfläche beim Start und nach einer Pause, bis Fingerabdruck, Gesicht oder PIN stimmen.
 * Die Oberfläche läuft darunter weiter, ein halb ausgefülltes Formular ist nach dem Entsperren noch da.
 */
class AppLock {

    interface Result {
        /** message ist null, wenn es geklappt hat oder der Nutzer selbst abgebrochen hat. */
        void done(boolean ok, String message);
    }

    static final String PREFS = "lebensordner.sperre", ENABLED = "an", MINUTES = "minuten";
    // Diese Kombination geht auf allen Android-Versionen, die die App unterstützt
    private static final int METHODS = Authenticators.BIOMETRIC_WEAK | Authenticators.DEVICE_CREDENTIAL;

    private final AppCompatActivity activity;
    private final View content;
    private final View cover;
    private final TextView text;
    private final Button button;
    private final SharedPreferences prefs;
    private final BiometricPrompt prompt;
    private final OnBackPressedCallback back;

    private Result waiting;
    private boolean locked;
    private boolean declined; // abgebrochen: nicht gleich noch einmal fragen, sonst kommt man nicht mehr heraus
    private long leftAt;

    AppLock(AppCompatActivity activity, View content) {
        this.activity = activity;
        this.content = content;
        prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        cover = activity.getLayoutInflater().inflate(R.layout.app_lock, null);
        text = cover.findViewById(R.id.lock_text);
        button = cover.findViewById(R.id.lock_button);
        button.setOnClickListener(v -> {
            if (available()) unlock();
            else activity.startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS));
        });
        cover.setVisibility(View.GONE);
        activity.addContentView(cover, new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.MATCH_PARENT));
        prompt = new BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                finish(true, null);
            }

            @Override
            public void onAuthenticationError(int code, @NonNull CharSequence message) {
                boolean byUser = code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_NEGATIVE_BUTTON;
                declined = code != BiometricPrompt.ERROR_CANCELED;
                finish(false, byUser || code == BiometricPrompt.ERROR_CANCELED ? null : message.toString());
            }
        });
        // Zurück führt bei gesperrter App hinaus und nicht in die verdeckte Oberfläche
        back = new OnBackPressedCallback(false) {
            @Override
            public void handleOnBackPressed() {
                activity.moveTaskToBack(true);
            }
        };
        activity.getOnBackPressedDispatcher().addCallback(activity, back);
        hideInRecents();
        if (enabled()) lock();
    }

    boolean enabled() {
        return prefs.getBoolean(ENABLED, false);
    }

    int minutes() {
        return prefs.getInt(MINUTES, 1);
    }

    boolean locked() {
        return locked;
    }

    boolean asking() {
        return waiting != null;
    }

    boolean available() {
        return BiometricManager.from(activity).canAuthenticate(METHODS) == BiometricManager.BIOMETRIC_SUCCESS;
    }

    void setMinutes(int minutes) {
        prefs.edit().putInt(MINUTES, Math.max(0, minutes)).apply();
    }

    /** Ein- und Ausschalten verlangen beide die Bestätigung: So ist sicher, dass das Entsperren hier auch klappt. */
    void setEnabled(boolean on, Result result) {
        if (on == enabled()) {
            result.done(true, null);
            return;
        }
        if (!available()) {
            if (!on) save(false); // Bildschirmsperre inzwischen entfernt
            result.done(!on, on ? activity.getString(R.string.lock_no_screen_lock) : null);
            return;
        }
        ask(activity.getString(on ? R.string.lock_turn_on : R.string.lock_turn_off), (ok, message) -> {
            if (ok) save(on);
            result.done(ok, message);
        });
    }

    private void save(boolean on) {
        prefs.edit().putBoolean(ENABLED, on).apply();
        hideInRecents();
    }

    void onStart() {
        // Während der Abfrage kann Android eine eigene Seite für die PIN zeigen; das zählt nicht als Verlassen der App
        if (waiting == null && enabled() && !locked && leftAt != 0 && SystemClock.elapsedRealtime() - leftAt >= minutes() * 60000L) lock();
        if (waiting == null) leftAt = 0;
    }

    void onResume() {
        if (!locked) return;
        showState(null);
        if (waiting == null && !declined && available()) unlock();
    }

    void onStop() {
        if (waiting != null) return;
        leftAt = SystemClock.elapsedRealtime();
        declined = false;
    }

    private void lock() {
        locked = true;
        declined = false;
        back.setEnabled(true);
        if (content != null) {
            ((InputMethodManager) activity.getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(content.getWindowToken(), 0);
            content.setVisibility(View.INVISIBLE);
        }
        cover.setVisibility(View.VISIBLE);
        showState(null);
    }

    private void unlock() {
        ask(activity.getString(R.string.lock_open), (ok, message) -> {
            if (!ok) {
                showState(message);
                return;
            }
            locked = false;
            leftAt = 0;
            back.setEnabled(false);
            cover.setVisibility(View.GONE);
            if (content != null) {
                content.setVisibility(View.VISIBLE);
                content.requestFocus();
            }
        });
    }

    private void showState(String message) {
        boolean can = available();
        text.setText(message != null ? message : activity.getString(can ? R.string.lock_locked : R.string.lock_no_screen_lock));
        button.setText(can ? R.string.lock_button : R.string.lock_settings);
    }

    private void ask(String title, Result result) {
        if (waiting != null) {
            result.done(false, null);
            return;
        }
        waiting = result;
        prompt.authenticate(new BiometricPrompt.PromptInfo.Builder().setTitle(title).setAllowedAuthenticators(METHODS).setConfirmationRequired(false).build());
    }

    private void finish(boolean ok, String message) {
        Result result = waiting;
        waiting = null;
        if (result != null) result.done(ok, message);
    }

    /** Die Übersicht der offenen Apps zeigt sonst ein Bild des letzten Inhalts. */
    private void hideInRecents() {
        boolean on = enabled();
        if (Build.VERSION.SDK_INT >= 33) activity.setRecentsScreenshotEnabled(!on);
        else if (on) activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        else activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
    }
}
