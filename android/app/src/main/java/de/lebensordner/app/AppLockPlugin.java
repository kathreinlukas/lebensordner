package de.lebensordner.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Einstellungen der App-Sperre für die Oberfläche. */
@CapacitorPlugin(name = "AppLock")
public class AppLockPlugin extends Plugin {

    private AppLock lock() {
        return ((MainActivity) getActivity()).lock;
    }

    private JSObject state() {
        AppLock lock = lock();
        return new JSObject().put("available", lock.available()).put("enabled", lock.enabled()).put("minutes", lock.minutes());
    }

    @PluginMethod
    public void status(PluginCall call) {
        getActivity().runOnUiThread(() -> call.resolve(state()));
    }

    @PluginMethod
    public void setMinutes(PluginCall call) {
        getActivity()
            .runOnUiThread(() -> {
                lock().setMinutes(call.getInt("minutes", 1));
                call.resolve(state());
            });
    }

    @PluginMethod
    public void setEnabled(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        getActivity().runOnUiThread(() -> lock().setEnabled(on, (ok, message) -> call.resolve(state().put("message", message))));
    }
}
