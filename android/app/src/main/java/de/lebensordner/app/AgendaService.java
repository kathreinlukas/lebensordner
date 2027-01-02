package de.lebensordner.app;

import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Liefert die Zeilen des Widgets. */
public class AgendaService extends RemoteViewsService {

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new Rows(getApplicationContext());
    }

    static class Rows implements RemoteViewsFactory {

        private final Context context;
        private List<JSONObject> rows = new ArrayList<>();

        Rows(Context context) {
            this.context = context;
        }

        @Override
        public void onDataSetChanged() {
            rows = current(AgendaWidget.items(context), System.currentTimeMillis());
        }

        @Override
        public int getCount() {
            return rows.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            List<JSONObject> list = rows;
            if (position >= list.size()) return null;
            JSONObject row = list.get(position);
            long now = System.currentTimeMillis();
            boolean late = late(row, now);
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_row);
            String meta = row.optString("meta"), when = when(row, now);
            views.setTextViewText(R.id.row_title, row.optString("title"));
            views.setTextViewText(R.id.row_when, when);
            views.setTextViewText(R.id.row_late, when);
            views.setViewVisibility(R.id.row_when, late ? View.GONE : View.VISIBLE);
            views.setViewVisibility(R.id.row_late, late ? View.VISIBLE : View.GONE);
            views.setTextViewText(R.id.row_meta, meta.isEmpty() ? "" : ", " + meta);
            tint(views, color(row.optString("tab"), row.optString("color")));
            views.setOnClickFillInIntent(
                R.id.row,
                new Intent().putExtra(AgendaWidget.WHAT, "eintrag").putExtra(AgendaWidget.ID, row.optString("id")).putExtra(AgendaWidget.TAB, row.optString("tab"))
            );
            return views;
        }

        private void tint(RemoteViews views, int color) {
            if (Build.VERSION.SDK_INT >= 31) views.setColor(R.id.row_dot, "setColorFilter", color); // wechselt mit hell und dunkel mit
            else views.setInt(R.id.row_dot, "setColorFilter", context.getColor(color));
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDestroy() {}
    }

    /** Einträge, die noch nicht vorbei sind. end = 0 heißt: bleibt, bis er erledigt ist. */
    static List<JSONObject> current(String json, long now) {
        List<JSONObject> out = new ArrayList<>();
        try {
            JSONArray all = new JSONArray(json);
            for (int i = 0; i < all.length(); i++) {
                JSONObject row = all.getJSONObject(i);
                long end = row.optLong("end");
                if (end == 0 || end > now) out.add(row);
            }
        } catch (JSONException e) {
            out.clear();
        }
        return out;
    }

    private static String iso(long time) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date(time));
    }

    static boolean late(JSONObject row, long now) {
        return row.optLong("end") == 0 && row.optString("day").compareTo(iso(now)) < 0;
    }

    static String when(JSONObject row, long now) {
        String day = row.optString("day"), time = row.optString("time"), today = iso(now), label;
        Calendar next = Calendar.getInstance();
        next.setTimeInMillis(now);
        next.add(Calendar.DAY_OF_MONTH, 1);
        if (late(row, now)) return "Überfällig";
        if (day.compareTo(today) <= 0) label = "Heute";
        else if (day.equals(iso(next.getTimeInMillis()))) label = "Morgen";
        else {
            String[] p = day.split("-");
            Calendar c = Calendar.getInstance();
            c.clear();
            c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]));
            String[] week = { "So", "Mo", "Di", "Mi", "Do", "Fr", "Sa" };
            label = week[c.get(Calendar.DAY_OF_WEEK) - 1] + ", " + c.get(Calendar.DAY_OF_MONTH) + "." + (c.get(Calendar.MONTH) + 1) + ".";
        }
        return time.isEmpty() ? label : label + ", " + time + " Uhr";
    }

    private static int color(String tab, String color) {
        switch (tab) {
            case "vertraege":
                return R.color.w_vertraege;
            case "notizen":
                return R.color.w_notizen;
            case "haus":
                return R.color.w_haus;
        }
        switch (color) {
            case "tuerkis":
                return R.color.w_tuerkis;
            case "gruen":
                return R.color.w_gruen;
            case "gelb":
                return R.color.w_gelb;
            case "orange":
                return R.color.w_orange;
            case "rot":
                return R.color.w_rot;
            case "pink":
                return R.color.w_pink;
            case "violett":
                return R.color.w_violett;
            case "grau":
                return R.color.w_grau;
            default:
                return R.color.w_blau;
        }
    }
}
