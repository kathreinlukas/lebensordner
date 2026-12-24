package de.lebensordner.app;

import android.Manifest;
import android.content.ContentUris;
import android.content.Intent;
import android.database.ContentObserver;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.CalendarContract;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

/** Brücke zwischen www/kalender.js und dem Kalender auf dem Handy. */
@CapacitorPlugin(
    name = "DeviceCalendar",
    permissions = @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR })
)
public class CalendarPlugin extends Plugin {

    private interface Work {
        JSObject run(CalendarStore store) throws Exception;
    }

    private ContentObserver observer;

    private void with(PluginCall call, Work work) {
        if (getPermissionState("calendar") != PermissionState.GRANTED) {
            call.reject("Kein Zugriff auf den Kalender", "NO_PERMISSION");
            return;
        }
        try {
            call.resolve(work.run(new CalendarStore(getContext().getContentResolver())));
        } catch (Exception e) {
            call.reject(e.getMessage() == null ? e.toString() : e.getMessage(), e);
        }
    }

    @PluginMethod
    public void listCalendars(PluginCall call) {
        with(call, store -> {
            watch();
            return new JSObject().put("calendars", store.calendars());
        });
    }

    @PluginMethod
    public void getEvents(PluginCall call) {
        with(call, store -> new JSObject().put("events", store.events(strings(call, "ids"), strings(call, "syncIds"))));
    }

    @PluginMethod
    public void listInstances(PluginCall call) {
        with(call, store ->
            new JSObject().put("events", store.instances(number(call, "from"), number(call, "to"), strings(call, "calendarIds")))
        );
    }

    @PluginMethod
    public void createEvent(PluginCall call) {
        with(call, store -> new JSObject().put("id", String.valueOf(store.create(number(call, "calendarId"), call.getData()))));
    }

    @PluginMethod
    public void updateEvent(PluginCall call) {
        with(call, store -> new JSObject().put("ok", store.update(number(call, "id"), call.getData())));
    }

    @PluginMethod
    public void removeEvent(PluginCall call) {
        with(call, store -> new JSObject().put("ok", store.remove(number(call, "id"))));
    }

    @PluginMethod
    public void openEvent(PluginCall call) {
        try {
            Uri uri = ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, number(call, "id"));
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, number(call, "begin"));
            intent.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, number(call, "end"));
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Keine Kalender-App gefunden", e);
        }
    }

    /** Meldet Änderungen, solange die App läuft, etwa wenn Google gerade neue Termine geladen hat. */
    private synchronized void watch() {
        if (observer != null) return;
        observer = new ContentObserver(new Handler(Looper.getMainLooper())) {
            @Override
            public void onChange(boolean selfChange) {
                notifyListeners("calendarChanged", new JSObject());
            }
        };
        getContext().getContentResolver().registerContentObserver(CalendarContract.CONTENT_URI, true, observer);
    }

    @Override
    protected void handleOnDestroy() {
        if (observer != null) getContext().getContentResolver().unregisterContentObserver(observer);
        observer = null;
    }

    private static long number(PluginCall call, String key) throws JSONException {
        return call.getData().getLong(key); // nimmt Zahlen und Zahlen als Text, wirft bei fehlendem Wert
    }

    private static List<String> strings(PluginCall call, String key) throws JSONException {
        List<String> out = new ArrayList<>();
        JSArray list = call.getArray(key, new JSArray());
        for (int i = 0; i < list.length(); i++) out.add(list.getString(i));
        return out;
    }
}
