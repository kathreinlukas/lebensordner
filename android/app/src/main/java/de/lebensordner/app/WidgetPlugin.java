package de.lebensordner.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Versorgt das Widget mit Einträgen und meldet der Oberfläche, was dort angetippt wurde. */
@CapacitorPlugin(name = "HomeWidget")
public class WidgetPlugin extends Plugin {

    private AppWidgetManager manager() {
        return AppWidgetManager.getInstance(getContext());
    }

    private boolean canPin() {
        return Build.VERSION.SDK_INT >= 26 && manager() != null && manager().isRequestPinAppWidgetSupported();
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(new JSObject().put("canPin", canPin()));
    }

    @PluginMethod
    public void set(PluginCall call) {
        AgendaWidget.store(getContext(), call.getString("items", "[]"));
        call.resolve();
    }

    @PluginMethod
    public void pin(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 26 && canPin()) manager().requestPinAppWidget(new ComponentName(getContext(), AgendaWidget.class), null, null);
        call.resolve();
    }

    /** Kommt beim Start und bei jedem Antippen; wird aufgehoben, bis die Oberfläche bereit ist. */
    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String what = intent.getStringExtra(AgendaWidget.WHAT);
        // Aus der Liste der letzten Apps kommt derselbe Auftrag noch einmal
        if (what == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        JSObject data = new JSObject().put("what", what).put("id", intent.getStringExtra(AgendaWidget.ID)).put("tab", intent.getStringExtra(AgendaWidget.TAB));
        intent.removeExtra(AgendaWidget.WHAT);
        notifyListeners("open", data, true);
    }
}
