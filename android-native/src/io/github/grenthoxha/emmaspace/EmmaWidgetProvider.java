package io.github.grenthoxha.emmaspace;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.widget.RemoteViews;

public class EmmaWidgetProvider extends AppWidgetProvider {
    public static final String PREFS = "emma_widget_prefs";
    public static final String KEY_HEADLINE = "headline";
    public static final String KEY_DETAIL = "detail";
    public static final String KEY_UPDATED = "updated";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId);
        }
    }

    public static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, EmmaWidgetProvider.class));
        for (int id : ids) {
            updateWidget(context, manager, id);
        }
    }

    private static void updateWidget(Context context, AppWidgetManager manager, int widgetId) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String headline = prefs.getString(KEY_HEADLINE, "Hap Emma’s Space");
        String detail = prefs.getString(KEY_DETAIL, "Detyrat, orari dhe fokusi i ditës");
        String updated = prefs.getString(KEY_UPDATED, "Sot");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_emma);
        views.setTextViewText(R.id.widget_headline, headline);
        views.setTextViewText(R.id.widget_detail, detail);
        views.setTextViewText(R.id.widget_time, updated);

        Intent launchIntent = new Intent(context, MainActivity.class);
        launchIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pending = PendingIntent.getActivity(context, 0, launchIntent, flags);
        views.setOnClickPendingIntent(R.id.widget_root, pending);

        manager.updateAppWidget(widgetId, views);
    }
}
