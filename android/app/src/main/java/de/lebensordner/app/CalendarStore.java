package de.lebensordner.app;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract.Attendees;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;
import android.provider.CalendarContract.Instances;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.TimeZone;

/** Liest und schreibt den Kalenderspeicher von Android. Den Abgleich mit Google übernimmt das Google-Konto auf dem Handy. */
class CalendarStore {

    private static final int CHUNK = 400; // SQLite erlaubt höchstens 999 Platzhalter je Abfrage

    private final ContentResolver resolver;

    CalendarStore(ContentResolver resolver) {
        this.resolver = resolver;
    }

    JSArray calendars() {
        JSArray out = new JSArray();
        String[] cols = {
            Calendars._ID,
            Calendars.CALENDAR_DISPLAY_NAME,
            Calendars.ACCOUNT_NAME,
            Calendars.ACCOUNT_TYPE,
            Calendars.OWNER_ACCOUNT,
            Calendars.CALENDAR_ACCESS_LEVEL,
            Calendars.SYNC_EVENTS,
            Calendars.VISIBLE
        };
        try (Cursor c = query(Calendars.CONTENT_URI, cols, null, null, Calendars._ID)) {
            while (c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("id", c.getLong(0));
                o.put("name", text(c, 1));
                o.put("account", text(c, 2));
                o.put("accountType", text(c, 3));
                o.put("owner", text(c, 4));
                o.put("writable", c.getInt(5) >= Calendars.CAL_ACCESS_CONTRIBUTOR);
                o.put("synced", c.getInt(6) == 1);
                o.put("visible", c.getInt(7) == 1);
                out.put(o);
            }
        }
        return out;
    }

    /** Einzelne Einträge nach Zeilennummer oder Google-Kennung; gelöschte fehlen im Ergebnis. */
    JSArray events(List<String> ids, List<String> syncIds) {
        Map<Long, JSObject> found = new HashMap<>();
        readEvents(Events._ID, ids, found);
        readEvents(Events._SYNC_ID, syncIds, found);
        JSArray out = new JSArray();
        for (JSObject o : found.values()) out.put(o);
        return out;
    }

    private void readEvents(String key, List<String> values, Map<Long, JSObject> found) {
        String[] cols = {
            Events._ID,
            Events._SYNC_ID,
            Events.CALENDAR_ID,
            Events.TITLE,
            Events.EVENT_LOCATION,
            Events.DESCRIPTION,
            Events.ALL_DAY,
            Events.DTSTART,
            Events.DTEND,
            Events.RRULE,
            Events.RDATE,
            Events.ORIGINAL_ID,
            Events.STATUS
        };
        for (int i = 0; i < values.size(); i += CHUNK) {
            List<String> part = values.subList(i, Math.min(values.size(), i + CHUNK));
            String where = key + " IN (" + marks(part.size()) + ") AND " + Events.DELETED + "=0";
            try (Cursor c = query(Events.CONTENT_URI, cols, where, part.toArray(new String[0]), null)) {
                while (c.moveToNext()) {
                    if (cancelled(c, 12)) continue;
                    JSObject o = common(c);
                    long begin = c.getLong(7);
                    o.put("begin", begin);
                    o.put("end", c.isNull(8) ? begin : c.getLong(8));
                    o.put("recurring", !text(c, 9).isEmpty() || !text(c, 10).isEmpty() || !c.isNull(11));
                    found.put(c.getLong(0), o);
                }
            }
        }
    }

    /** Alle Vorkommen im Zeitraum, Serientermine also einmal pro Tag, an dem sie stattfinden. */
    JSArray instances(long from, long to, List<String> calendarIds) {
        JSArray out = new JSArray();
        if (calendarIds.isEmpty()) return out;
        String[] cols = {
            Instances.EVENT_ID,
            Events._SYNC_ID,
            Instances.CALENDAR_ID,
            Instances.TITLE,
            Instances.EVENT_LOCATION,
            Instances.DESCRIPTION,
            Instances.ALL_DAY,
            Instances.BEGIN,
            Instances.END,
            Instances.RRULE,
            Instances.RDATE,
            Instances.ORIGINAL_ID,
            Instances.STATUS,
            Instances.SELF_ATTENDEE_STATUS,
            Instances.DISPLAY_COLOR
        };
        Uri.Builder uri = Instances.CONTENT_URI.buildUpon();
        ContentUris.appendId(uri, from);
        ContentUris.appendId(uri, to);
        String where = Instances.CALENDAR_ID + " IN (" + marks(calendarIds.size()) + ")";
        List<JSObject> list = new ArrayList<>();
        Map<String, Integer> guests = new HashMap<>();
        try (Cursor c = query(uri.build(), cols, where, calendarIds.toArray(new String[0]), Instances.BEGIN)) {
            while (c.moveToNext()) {
                if (cancelled(c, 12) || c.getInt(13) == Attendees.ATTENDEE_STATUS_DECLINED) continue;
                JSObject o = common(c);
                o.put("begin", c.getLong(7));
                o.put("end", c.getLong(8));
                o.put("recurring", !text(c, 9).isEmpty() || !text(c, 10).isEmpty() || !c.isNull(11));
                // Farbe des Termins, sonst die seines Kalenders; ohne Deckkraft
                if (!c.isNull(14)) o.put("color", c.getInt(14) & 0xFFFFFF);
                list.add(o);
                guests.put(c.getString(0), 0);
            }
        }
        countGuests(guests);
        for (JSObject o : list) {
            Integer n = guests.get(o.getString("id"));
            o.put("guests", n != null && n > 1);
            out.put(o);
        }
        return out;
    }

    private void countGuests(Map<String, Integer> guests) {
        List<String> ids = new ArrayList<>(guests.keySet());
        for (int i = 0; i < ids.size(); i += CHUNK) {
            List<String> part = ids.subList(i, Math.min(ids.size(), i + CHUNK));
            String where = Attendees.EVENT_ID + " IN (" + marks(part.size()) + ")";
            try (Cursor c = query(Attendees.CONTENT_URI, new String[] { Attendees.EVENT_ID }, where, part.toArray(new String[0]), null)) {
                while (c.moveToNext()) {
                    Integer n = guests.get(c.getString(0));
                    guests.put(c.getString(0), n == null ? 1 : n + 1);
                }
            }
        }
    }

    long create(long calendarId, JSObject event) {
        ContentValues v = values(event);
        v.put(Events.CALENDAR_ID, calendarId);
        Uri uri = resolver.insert(Events.CONTENT_URI, v);
        if (uri == null) throw new IllegalStateException("Kalender hat den Eintrag nicht angenommen");
        return ContentUris.parseId(uri);
    }

    /** Schreibt nur die übergebenen Felder. */
    boolean update(long id, JSObject event) {
        return resolver.update(ContentUris.withAppendedId(Events.CONTENT_URI, id), values(event), null, null) > 0;
    }

    boolean remove(long id) {
        return resolver.delete(ContentUris.withAppendedId(Events.CONTENT_URI, id), null, null) > 0;
    }

    private static ContentValues values(JSObject e) {
        ContentValues v = new ContentValues();
        if (e.has("title")) v.put(Events.TITLE, e.getString("title"));
        if (e.has("location")) v.put(Events.EVENT_LOCATION, e.getString("location"));
        if (e.has("note")) v.put(Events.DESCRIPTION, e.getString("note"));
        if (e.has("begin")) {
            boolean allDay = Boolean.TRUE.equals(e.getBoolean("allDay", false));
            v.put(Events.ALL_DAY, allDay ? 1 : 0);
            v.put(Events.DTSTART, e.optLong("begin"));
            v.put(Events.DTEND, e.optLong("end"));
            // Ganztägige Einträge verlangt Android in UTC
            v.put(Events.EVENT_TIMEZONE, allDay ? "UTC" : TimeZone.getDefault().getID());
        }
        return v;
    }

    private static JSObject common(Cursor c) {
        JSObject o = new JSObject();
        o.put("id", c.getString(0)); // als Text, damit JS und Java dieselbe Form vergleichen
        o.put("sync", text(c, 1));
        o.put("cal", c.getLong(2));
        o.put("title", text(c, 3));
        o.put("location", text(c, 4));
        o.put("note", text(c, 5));
        o.put("allDay", c.getInt(6) == 1);
        return o;
    }

    private static boolean cancelled(Cursor c, int col) {
        return !c.isNull(col) && c.getInt(col) == Events.STATUS_CANCELED;
    }

    private Cursor query(Uri uri, String[] cols, String where, String[] args, String order) {
        Cursor c = resolver.query(uri, cols, where, args, order);
        // Ein fehlendes Ergebnis darf nie wie „alles gelöscht“ aussehen
        if (c == null) throw new IllegalStateException("Kalender ist gerade nicht erreichbar");
        return c;
    }

    private static String text(Cursor c, int col) {
        String s = c.getString(col);
        return s == null ? "" : s;
    }

    private static String marks(int n) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < n; i++) b.append(i == 0 ? "?" : ",?");
        return b.toString();
    }
}
