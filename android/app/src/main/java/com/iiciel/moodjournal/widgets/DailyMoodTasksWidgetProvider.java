package com.iiciel.moodjournal.widgets;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.widget.RemoteViews;

import com.iiciel.moodjournal.R;

public class DailyMoodTasksWidgetProvider extends AppWidgetProvider {
  @Override
  public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
    for (int appWidgetId : appWidgetIds) update(context, appWidgetManager, appWidgetId);
  }

  static void update(Context context, AppWidgetManager manager, int id) {
    DailyMoodWidgetUtils.TaskSummary summary = DailyMoodWidgetUtils.loadTaskSummary(context);
    RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_tasks);
    views.setTextViewText(R.id.widgetTitle, summary.due > 0 ? summary.due + " due now" : summary.open + " open");
    views.setTextViewText(R.id.widgetValue, summary.nextTitle);
    views.setTextViewText(R.id.widgetDetail, summary.detail);
    views.setOnClickPendingIntent(R.id.widgetRoot, DailyMoodWidgetUtils.openApp(context, "tasks", 301));
    views.setOnClickPendingIntent(R.id.widgetAction, DailyMoodWidgetUtils.openApp(context, "tasks", 302));
    manager.updateAppWidget(id, views);
  }
}
