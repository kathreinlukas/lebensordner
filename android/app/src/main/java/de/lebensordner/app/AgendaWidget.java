package de.lebensordner.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.widget.RemoteViews;

/** Widget am Startbildschirm: nächste Termine, Aufgaben und Fristen. Die Einträge wählt www/widget.js aus. */
public class AgendaWidget extends AppWidgetProvider {

    static final String WHAT = "widget.was", ID = "widget.id", TAB = "widget.bereich";
    private static final String PREFS = "lebensordner.widget", ITEMS = "eintraege";

    static String items(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(ITEMS, "[]");
    }

    static void store(Context context, String items) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(ITEMS, items).apply();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        if (manager == null) return; // Geräte ohne Widgets
        refreshList(manager, manager.getAppWidgetIds(new ComponentName(context, AgendaWidget.class)));
    }

    @SuppressWarnings("deprecation") // der Nachfolger braucht Android 12
    private static void refreshList(AppWidgetManager manager, int[] ids) {
        if (ids.length > 0) manager.notifyAppWidgetViewDataChanged(ids, R.id.widget_list);
    }

    /** Läuft auch alle 30 Minuten von selbst, damit Vergangenes verschwindet und der Tageswechsel stimmt. */
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context, id));
        refreshList(manager, ids);
    }

    @SuppressWarnings("deprecation")
    static RemoteViews views(Context context, int id) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_agenda);
        Intent list = new Intent(context, AgendaService.class).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        list.setData(Uri.parse(list.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widget_list, list);
        views.setEmptyView(R.id.widget_list, R.id.widget_empty);
        // Jede Zeile ergänzt ihren Eintrag, deshalb muss die Vorlage veränderbar sein
        views.setPendingIntentTemplate(R.id.widget_list, open(context, "zeile", Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
        views.setOnClickPendingIntent(R.id.widget_date, open(context, "heute", PendingIntent.FLAG_IMMUTABLE));
        views.setOnClickPendingIntent(R.id.widget_empty, open(context, "heute", PendingIntent.FLAG_IMMUTABLE));
        views.setOnClickPendingIntent(R.id.widget_note, open(context, "notiz", PendingIntent.FLAG_IMMUTABLE));
        views.setOnClickPendingIntent(R.id.widget_expense, open(context, "ausgabe", PendingIntent.FLAG_IMMUTABLE));
        return views;
    }

    private static PendingIntent open(Context context, String what, int flags) {
        Intent intent = new Intent(context, MainActivity.class).setAction("de.lebensordner.app.WIDGET_" + what).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (!what.equals("zeile")) intent.putExtra(WHAT, what).putExtra(TAB, what.equals("heute") ? "heute" : null);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | flags);
    }
}
