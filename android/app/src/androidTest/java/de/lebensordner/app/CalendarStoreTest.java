package de.lebensordner.app;

import static org.junit.Assert.*;

import android.Manifest;
import android.app.Instrumentation;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.net.Uri;
import android.provider.CalendarContract;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import java.util.Collections;
import java.util.List;
import org.json.JSONObject;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Prüft CalendarStore gegen den echten Kalenderspeicher von Android, mit einem eigenen Testkalender. */
@RunWith(AndroidJUnit4.class)
public class CalendarStoreTest {

    private static final long HOUR = 3600000L, DAY = 24 * HOUR;
    private static final List<String> NONE = Collections.emptyList();

    private ContentResolver resolver;
    private CalendarStore store;
    private long calendar;

    @Before
    public void setUp() {
        Instrumentation in = InstrumentationRegistry.getInstrumentation();
        String app = in.getTargetContext().getPackageName();
        in.getUiAutomation().grantRuntimePermission(app, Manifest.permission.READ_CALENDAR);
        in.getUiAutomation().grantRuntimePermission(app, Manifest.permission.WRITE_CALENDAR);
        resolver = in.getTargetContext().getContentResolver();
        store = new CalendarStore(resolver);
        ContentValues v = new ContentValues();
        v.put(Calendars.ACCOUNT_NAME, "test");
        v.put(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL);
        v.put(Calendars.NAME, "test");
        v.put(Calendars.CALENDAR_DISPLAY_NAME, "Testkalender");
        v.put(Calendars.CALENDAR_ACCESS_LEVEL, Calendars.CAL_ACCESS_OWNER);
        v.put(Calendars.OWNER_ACCOUNT, "test");
        v.put(Calendars.CALENDAR_COLOR, 0xFF0B8043);
        v.put(Calendars.SYNC_EVENTS, 1);
        v.put(Calendars.VISIBLE, 1);
        calendar = ContentUris.parseId(resolver.insert(asSync(Calendars.CONTENT_URI), v));
    }

    @After
    public void tearDown() {
        resolver.delete(asSync(ContentUris.withAppendedId(Calendars.CONTENT_URI, calendar)), null, null);
    }

    private static Uri asSync(Uri uri) {
        return uri
            .buildUpon()
            .appendQueryParameter(CalendarContract.CALLER_IS_SYNCADAPTER, "true")
            .appendQueryParameter(Calendars.ACCOUNT_NAME, "test")
            .appendQueryParameter(Calendars.ACCOUNT_TYPE, CalendarContract.ACCOUNT_TYPE_LOCAL)
            .build();
    }

    private static JSObject event(String title, long begin, long end, boolean allDay) {
        return new JSObject().put("title", title).put("location", "Wien").put("note", "Karte").put("begin", begin).put("end", end).put("allDay", allDay);
    }

    private JSObject one(long id) throws Exception {
        JSArray a = store.events(Collections.singletonList(String.valueOf(id)), NONE);
        assertEquals(1, a.length());
        return (JSObject) a.get(0);
    }

    private JSArray in(long from, long to) {
        return store.instances(from, to, Collections.singletonList(String.valueOf(calendar)));
    }

    @Test
    public void listsCalendar() throws Exception {
        JSArray all = store.calendars();
        JSONObject mine = null;
        for (int i = 0; i < all.length(); i++) if (all.getJSONObject(i).getLong("id") == calendar) mine = all.getJSONObject(i);
        assertNotNull(mine);
        assertEquals("Testkalender", mine.getString("name"));
        assertTrue(mine.getBoolean("writable") && mine.getBoolean("synced") && mine.getBoolean("visible"));
    }

    @Test
    public void createUpdateRemove() throws Exception {
        long begin = (System.currentTimeMillis() / HOUR + 24) * HOUR;
        long id = store.create(calendar, event("Zahnarzt", begin, begin + HOUR, false));
        JSObject e = one(id);
        assertEquals("Zahnarzt", e.getString("title"));
        assertEquals(begin, e.getLong("begin"));
        assertEquals(begin + HOUR, e.getLong("end"));
        assertEquals(calendar, e.getLong("cal"));
        assertFalse(e.getBoolean("recurring"));

        assertTrue(store.update(id, new JSObject().put("title", "Neu")));
        e = one(id);
        assertEquals("Neu", e.getString("title"));
        assertEquals("Wien", e.getString("location"));
        assertEquals(begin, e.getLong("begin"));

        // von einer Uhrzeit auf ganztägig und zurück
        long day = (begin / DAY + 1) * DAY;
        assertTrue(store.update(id, new JSObject().put("begin", day).put("end", day + DAY).put("allDay", true)));
        e = one(id);
        assertTrue(e.getBoolean("allDay"));
        assertEquals(day, e.getLong("begin"));
        assertEquals(day + DAY, e.getLong("end"));
        assertTrue(store.update(id, new JSObject().put("begin", begin).put("end", begin + HOUR).put("allDay", false)));
        assertFalse(one(id).getBoolean("allDay"));

        assertEquals(1, in(begin - DAY, begin + DAY).length());
        assertTrue(store.remove(id));
        assertEquals(0, store.events(Collections.singletonList(String.valueOf(id)), NONE).length());
        assertEquals(0, in(begin - DAY, begin + DAY).length());
    }

    @Test
    public void findsBySyncIdAndHidesLocallyDeleted() throws Exception {
        long begin = System.currentTimeMillis() + DAY;
        long id = store.create(calendar, event("Mit Kennung", begin, begin + HOUR, false));
        ContentValues v = new ContentValues();
        v.put(Events._SYNC_ID, "google-1");
        v.put(Events.DIRTY, 0);
        assertEquals(1, resolver.update(asSync(ContentUris.withAppendedId(Events.CONTENT_URI, id)), v, null, null));
        JSArray found = store.events(NONE, Collections.singletonList("google-1"));
        assertEquals(1, found.length());
        assertEquals(String.valueOf(id), found.getJSONObject(0).getString("id"));
        assertEquals("google-1", found.getJSONObject(0).getString("sync"));
        // bleibt bis zum nächsten Abgleich als „gelöscht“ in der Tabelle stehen und darf nicht mehr erscheinen
        assertTrue(store.remove(id));
        assertEquals(0, store.events(Collections.singletonList(String.valueOf(id)), Collections.singletonList("google-1")).length());
    }

    @Test
    public void readsColorOfEventOrCalendar() throws Exception {
        long begin = System.currentTimeMillis() + DAY;
        long id = store.create(calendar, event("Farbig", begin, begin + HOUR, false));
        assertEquals(0x0B8043, in(begin - HOUR, begin + DAY).getJSONObject(0).getInt("color"));
        ContentValues v = new ContentValues();
        v.put(Events.EVENT_COLOR, 0xFFD50000);
        assertEquals(1, resolver.update(ContentUris.withAppendedId(Events.CONTENT_URI, id), v, null, null));
        assertEquals(0xD50000, in(begin - HOUR, begin + DAY).getJSONObject(0).getInt("color"));
    }

    @Test
    public void expandsSeries() throws Exception {
        long begin = (System.currentTimeMillis() / HOUR + 24) * HOUR;
        ContentValues v = new ContentValues();
        v.put(Events.CALENDAR_ID, calendar);
        v.put(Events.TITLE, "Yoga");
        v.put(Events.DTSTART, begin);
        v.put(Events.DURATION, "PT1H");
        v.put(Events.RRULE, "FREQ=DAILY;COUNT=5");
        v.put(Events.EVENT_TIMEZONE, "UTC");
        assertNotNull(resolver.insert(Events.CONTENT_URI, v));
        JSArray list = in(begin - HOUR, begin + 10 * DAY);
        assertEquals(5, list.length());
        assertTrue(list.getJSONObject(4).getBoolean("recurring"));
        assertFalse(list.getJSONObject(4).getBoolean("guests"));
        assertEquals(begin + 4 * DAY, list.getJSONObject(4).getLong("begin"));
    }
}
