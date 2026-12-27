package de.lebensordner.app;

import android.app.Activity;
import android.app.PendingIntent;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Scope;
import java.util.Collections;

/**
 * Zugang zu Google Drive für www/abgleich.js. Google erkennt die App an Paketname und Signatur,
 * deshalb steht hier keine Kennung. Die App sieht nur Dateien, die sie selbst angelegt hat (drive.file).
 */
@CapacitorPlugin(name = "DriveAuth")
public class DriveAuthPlugin extends Plugin {

    private static final Scope DRIVE_FILE = new Scope("https://www.googleapis.com/auth/drive.file");

    private ActivityResultLauncher<IntentSenderRequest> consent;
    private PluginCall waiting;

    @Override
    public void load() {
        consent = bridge.registerForActivityResult(new ActivityResultContracts.StartIntentSenderForResult(), this::onConsent);
    }

    private AuthorizationClient client() {
        return Identity.getAuthorizationClient(getActivity());
    }

    /** Liefert ein Zugangstoken. Nur mit ask = true darf dabei ein Anmeldefenster erscheinen. */
    @PluginMethod
    public void token(PluginCall call) {
        boolean ask = Boolean.TRUE.equals(call.getBoolean("ask", false));
        AuthorizationRequest request = AuthorizationRequest.builder().setRequestedScopes(Collections.singletonList(DRIVE_FILE)).build();
        client()
            .authorize(request)
            .addOnSuccessListener(result -> {
                if (!result.hasResolution()) {
                    done(call, result);
                } else if (ask) {
                    ask(call, result.getPendingIntent());
                } else {
                    call.reject("Noch nicht bei Google angemeldet", "AUTH");
                }
            })
            .addOnFailureListener(e -> fail(call, e));
    }

    private void ask(PluginCall call, PendingIntent intent) {
        if (intent == null) {
            call.reject("Google bietet keine Anmeldung an", "AUTH");
            return;
        }
        if (waiting != null) waiting.reject("Anmeldung abgebrochen", "CANCELED");
        waiting = call;
        try {
            consent.launch(new IntentSenderRequest.Builder(intent.getIntentSender()).build());
        } catch (RuntimeException e) {
            waiting = null;
            fail(call, e);
        }
    }

    private void onConsent(ActivityResult result) {
        PluginCall call = waiting;
        waiting = null;
        if (call == null) return;
        // Auch ein abgelehnter oder falsch eingerichteter Zugang kommt als „abgebrochen“ zurück; der Grund steht in den Daten
        if (result.getData() == null) {
            call.reject("Anmeldung abgebrochen", "CANCELED");
            return;
        }
        try {
            done(call, client().getAuthorizationResultFromIntent(result.getData()));
        } catch (ApiException e) {
            if (result.getResultCode() == Activity.RESULT_CANCELED && e.getStatusCode() == CommonStatusCodes.CANCELED) {
                call.reject("Anmeldung abgebrochen", "CANCELED");
            } else {
                fail(call, e);
            }
        }
    }

    private void done(PluginCall call, AuthorizationResult result) {
        if (result.getAccessToken() == null || !result.getGrantedScopes().contains(DRIVE_FILE.getScopeUri())) {
            call.reject("Ohne Zugriff auf Google Drive geht der Abgleich nicht", "AUTH");
            return;
        }
        call.resolve(new JSObject().put("token", result.getAccessToken()));
    }

    private void fail(PluginCall call, Exception e) {
        int status = e instanceof ApiException ? ((ApiException) e).getStatusCode() : 0;
        if (status == CommonStatusCodes.NETWORK_ERROR || status == CommonStatusCodes.TIMEOUT) {
            call.reject("Keine Verbindung zu Google", "OFFLINE", e);
        } else if (status == CommonStatusCodes.DEVELOPER_ERROR) {
            call.reject("Google kennt diese App noch nicht. Prüfe Paketname und SHA-1 in Schritt 2 der Anleitung.", "AUTH", e);
        } else {
            call.reject(e.getMessage() == null ? e.toString() : e.getMessage(), "AUTH", e);
        }
    }

    /** Verwirft ein abgelaufenes Token, damit Google beim nächsten Mal ein neues ausstellt. */
    @PluginMethod
    public void forget(PluginCall call) {
        client()
            .clearToken(ClearTokenRequest.builder().setToken(call.getString("token", "")).build())
            .addOnCompleteListener(t -> call.resolve());
    }
}
