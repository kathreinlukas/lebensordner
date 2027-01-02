package de.lebensordner.app;

import static org.junit.Assert.*;

import android.appwidget.AppWidgetHost;
import android.appwidget.AppWidgetHostView;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ListView;
import android.widget.TextView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Zeigt das Widget in einem eigenen Startbildschirm und tippt es an. */
@RunWith(AndroidJUnit4.class)
public class AgendaWidgetTest {

    private static final long DAY = 86400000L;

    private static JSONObject row(String title, long day, String time, long end, String tab, String meta) throws Exception {
        return new JSONObject()
            .put("id", title)
            .put("tab", tab)
            .put("color", "")
            .put("day", new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date(day)))
            .put("time", time)
            .put("end", end)
            .put("title", title)
            .put("meta", meta);
    }

    @Test
    public void dropsPastAndNamesDays() throws Exception {
        long now = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.ROOT).parse("2027-01-31 12:00").getTime();
        String json = new JSONArray()
            .put(row("vorbei", now, "08:00", now - 1, "termine", ""))
            .put(row("Steuer", now - 3 * DAY, "", 0, "notizen", ""))
            .put(row("Arzt", now, "15:30", now + 1000, "termine", ""))
            .put(row("Reifen", now + DAY, "", 0, "notizen", ""))
            .put(row("Vertrag", now + 2 * DAY, "", now + 3 * DAY, "vertraege", ""))
            .toString();
        List<JSONObject> rows = AgendaService.current(json, now);
        String[] when = { "Überfällig", "Heute, 15:30 Uhr", "Morgen", "Di, 2.2." };
        assertEquals(when.length, rows.size());
        for (int i = 0; i < when.length; i++) assertEquals(when[i], AgendaService.when(rows.get(i), now));
        // Zwei Tage später, ohne dass die App offen war
        rows = AgendaService.current(json, now + 2 * DAY);
        assertEquals("Überfällig", AgendaService.when(rows.get(1), now + 2 * DAY));
        assertEquals("Heute", AgendaService.when(rows.get(2), now + 2 * DAY));
        assertEquals(0, AgendaService.current("kaputt", now).size());
    }

    @Test
    public void showsRowsAndOpensForm() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Shell.run("pm grant " + context.getPackageName() + " android.permission.POST_NOTIFICATIONS");
        Shell.run("appwidget grantbind --package " + context.getPackageName() + " --user 0");
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        AppWidgetHost host = new AppWidgetHost(context, 1);
        int id = host.allocateAppWidgetId();
        assertTrue("Widget angemeldet", manager.bindAppWidgetIdIfAllowed(id, new ComponentName(context, AgendaWidget.class)));
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            assertTrue("Oberfläche bereit", Shell.until(40, () -> "true".equals(js(app, "!!document.querySelector('#gearBtn')"))));
            Thread.sleep(2000); // die App schickt zuerst ihre eigene, leere Liste
            long now = System.currentTimeMillis();
            AgendaWidget.store(context, new JSONArray()
                .put(row("Steuerunterlagen sortieren", now - 3 * DAY, "", 0, "notizen", ""))
                .put(row("Zahnarzt Kontrolle", now + DAY, "08:30", now + 2 * DAY, "termine", "bis 09:15 Uhr, Praxis Dr. Berger"))
                .put(row("Handyvertrag", now + 4 * DAY, "", now + 5 * DAY, "vertraege", "Letzter Tag zum Kündigen"))
                .toString());
            AtomicReference<AppWidgetHostView> view = new AtomicReference<>();
            app.onActivity(a -> {
                host.startListening();
                float dp = a.getResources().getDisplayMetrics().density;
                AppWidgetHostView v = host.createView(context, id, manager.getAppWidgetInfo(id));
                v.setBackgroundColor(0xFF6C8A80);
                a.addContentView(v, new FrameLayout.LayoutParams((int) (310 * dp), (int) (270 * dp), Gravity.CENTER));
                view.set(v);
            });
            assertTrue("drei Zeilen", Shell.until(20, () -> {
                ListView list = view.get().findViewById(R.id.widget_list);
                return list != null && list.getChildCount() == 3;
            }));
            Thread.sleep(1000);
            Shell.run("screencap -p /sdcard/widget.png");
            app.onActivity(a -> {
                View row = ((ListView) view.get().findViewById(R.id.widget_list)).getChildAt(0);
                assertEquals("Steuerunterlagen sortieren", ((TextView) row.findViewById(R.id.row_title)).getText().toString());
                assertEquals(View.VISIBLE, row.findViewById(R.id.row_late).getVisibility());
                view.get().findViewById(R.id.widget_expense).performClick();
            });
            assertTrue("Ausgabe öffnet sich", Shell.until(20, () -> "true".equals(js(app, "!!document.querySelector('#b_amount')"))));
        } finally {
            host.deleteHost();
        }
    }

    private static String js(ActivityScenario<MainActivity> app, String code) throws Exception {
        AtomicReference<String> out = new AtomicReference<>();
        app.onActivity(a -> a.getBridge().getWebView().evaluateJavascript(code, out::set));
        Shell.until(3, () -> out.get() != null);
        return out.get();
    }
}
