package com.iiciel.moodjournal.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.iiciel.moodjournal.R;

public class DailyMoodMoodWidgetProvider extends AppWidgetProvider {
  @Override
  public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
    for (int appWidgetId : appWidgetIds) update(context, appWidgetManager, appWidgetId);
  }

  static void update(Context context, AppWidgetManager manager, int id) {
    DailyMoodWidgetUtils.MoodSummary summary = DailyMoodWidgetUtils.loadMoodSummary(context);
    RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_mood);
    views.setTextViewText(R.id.widgetTitle, summary.logged ? DailyMoodWidgetUtils.moodLabel(summary.mood) : "Log mood");
    views.setTextViewText(R.id.widgetValue, summary.logged ? summary.mood + "/5 today" : "How are you?");
    views.setTextViewText(R.id.widgetDetail, summary.weekCount > 0 ? DailyMoodWidgetUtils.averageLabel(summary.weekAverage) : "Start today's entry.");
    views.setOnClickPendingIntent(R.id.widgetRoot, DailyMoodWidgetUtils.openApp(context, "mood", 401));
    views.setOnClickPendingIntent(R.id.widgetAction, DailyMoodWidgetUtils.openApp(context, "entry", 402));
    manager.updateAppWidget(id, views);
  }
}
