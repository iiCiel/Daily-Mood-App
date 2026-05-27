package com.iiciel.moodjournal.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.iiciel.moodjournal.R;

public class DailyMoodPomodoroWidgetProvider extends AppWidgetProvider {
  @Override
  public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
    for (int appWidgetId : appWidgetIds) update(context, appWidgetManager, appWidgetId);
  }

  static void update(Context context, AppWidgetManager manager, int id) {
    DailyMoodWidgetUtils.FocusSummary summary = DailyMoodWidgetUtils.loadFocusSummary(context);
    RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_pomodoro);
    views.setTextViewText(R.id.widgetTitle, "25:00 ready");
    views.setTextViewText(R.id.widgetValue, summary.minutes + " min today");
    views.setTextViewText(R.id.widgetDetail, summary.sessions + " sessions - " + summary.nextTask);
    views.setOnClickPendingIntent(R.id.widgetRoot, DailyMoodWidgetUtils.openApp(context, "focus", 501));
    views.setOnClickPendingIntent(R.id.widgetAction, DailyMoodWidgetUtils.openApp(context, "focus", 502));
    manager.updateAppWidget(id, views);
  }
}
