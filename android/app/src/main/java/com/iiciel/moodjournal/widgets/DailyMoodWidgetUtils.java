package com.iiciel.moodjournal.widgets;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;

import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;

class DailyMoodWidgetUtils {
  static class TaskSummary {
    int open = 0;
    int due = 0;
    String nextTitle = "Open Daily Mood";
    String detail = "Capture what needs attention.";
  }

  static class MoodSummary {
    boolean logged = false;
    int mood = 0;
    double weekAverage = 0;
    int weekCount = 0;
  }

  static class FocusSummary {
    int minutes = 0;
    int sessions = 0;
    String nextTask = "Ready for a focus block";
  }

  static PendingIntent openApp(Context context, String path, int requestCode) {
    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("mood-journal://" + path));
    intent.setPackage(context.getPackageName());
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
    return PendingIntent.getActivity(
      context,
      requestCode,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
    );
  }

  static TaskSummary loadTaskSummary(Context context) {
    TaskSummary summary = new TaskSummary();
    SQLiteDatabase db = openDatabase(context);
    if (db == null) return summary;
    Cursor cursor = null;
    try {
      cursor = db.rawQuery(
        "SELECT COUNT(*) FROM tasks t " +
          "LEFT JOIN task_lists l ON l.id = t.list_id " +
          "LEFT JOIN projects p ON p.id = t.project_id " +
          "WHERE t.completed = 0 AND (l.archived = 0 OR l.id IS NULL) AND (p.archived = 0 OR p.id IS NULL)",
        null
      );
      if (cursor.moveToFirst()) summary.open = cursor.getInt(0);
      close(cursor);

      cursor = db.rawQuery(
        "SELECT COUNT(*) FROM tasks t " +
          "LEFT JOIN task_lists l ON l.id = t.list_id " +
          "LEFT JOIN projects p ON p.id = t.project_id " +
          "WHERE t.completed = 0 AND t.due_date IS NOT NULL AND t.due_date <= ? " +
          "AND (l.archived = 0 OR l.id IS NULL) AND (p.archived = 0 OR p.id IS NULL)",
        new String[] { today() }
      );
      if (cursor.moveToFirst()) summary.due = cursor.getInt(0);
      close(cursor);

      cursor = db.rawQuery(
        "SELECT t.title, COALESCE(l.title, '') FROM tasks t " +
          "LEFT JOIN task_lists l ON l.id = t.list_id " +
          "LEFT JOIN projects p ON p.id = t.project_id " +
          "WHERE t.completed = 0 AND (l.archived = 0 OR l.id IS NULL) AND (p.archived = 0 OR p.id IS NULL) " +
          "ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date ASC, t.position ASC, t.created_at DESC LIMIT 1",
        null
      );
      if (cursor.moveToFirst()) {
        summary.nextTitle = cursor.getString(0);
        String list = cursor.getString(1);
        summary.detail = list == null || list.length() == 0 ? "Next task" : list;
      } else if (summary.open == 0) {
        summary.nextTitle = "No open tasks";
        summary.detail = "You are clear.";
      }
    } catch (Exception ignored) {
    } finally {
      close(cursor);
      close(db);
    }
    return summary;
  }

  static MoodSummary loadMoodSummary(Context context) {
    MoodSummary summary = new MoodSummary();
    SQLiteDatabase db = openDatabase(context);
    if (db == null) return summary;
    Cursor cursor = null;
    try {
      cursor = db.rawQuery("SELECT mood FROM entries WHERE date = ? LIMIT 1", new String[] { today() });
      if (cursor.moveToFirst()) {
        summary.logged = true;
        summary.mood = cursor.getInt(0);
      }
      close(cursor);

      cursor = db.rawQuery(
        "SELECT AVG(mood), COUNT(*) FROM entries WHERE date >= ?",
        new String[] { daysAgo(6) }
      );
      if (cursor.moveToFirst()) {
        summary.weekAverage = cursor.isNull(0) ? 0 : cursor.getDouble(0);
        summary.weekCount = cursor.getInt(1);
      }
    } catch (Exception ignored) {
    } finally {
      close(cursor);
      close(db);
    }
    return summary;
  }

  static FocusSummary loadFocusSummary(Context context) {
    FocusSummary summary = new FocusSummary();
    SQLiteDatabase db = openDatabase(context);
    if (db == null) return summary;
    Cursor cursor = null;
    try {
      cursor = db.rawQuery(
        "SELECT SUM(duration), COUNT(*) FROM pomodoro_sessions WHERE completed = 1 AND date = ?",
        new String[] { today() }
      );
      if (cursor.moveToFirst()) {
        summary.minutes = cursor.isNull(0) ? 0 : cursor.getInt(0);
        summary.sessions = cursor.getInt(1);
      }
      close(cursor);

      cursor = db.rawQuery(
        "SELECT title FROM tasks WHERE completed = 0 ORDER BY CASE WHEN due_date IS NULL THEN 1 ELSE 0 END, due_date ASC, position ASC LIMIT 1",
        null
      );
      if (cursor.moveToFirst()) summary.nextTask = cursor.getString(0);
    } catch (Exception ignored) {
    } finally {
      close(cursor);
      close(db);
    }
    return summary;
  }

  static String moodLabel(int mood) {
    switch (mood) {
      case 1: return "Low";
      case 2: return "Heavy";
      case 3: return "Okay";
      case 4: return "Good";
      case 5: return "Great";
      default: return "Not logged";
    }
  }

  static String averageLabel(double value) {
    if (value <= 0) return "No week data yet";
    return String.format(Locale.US, "7-day avg %.1f", value);
  }

  private static SQLiteDatabase openDatabase(Context context) {
    File[] candidates = new File[] {
      context.getDatabasePath("mood_journal.db"),
      new File(context.getFilesDir(), "SQLite/mood_journal.db"),
      new File(context.getFilesDir(), "SQLite/mood_journal.db.db"),
      new File(context.getNoBackupFilesDir(), "SQLite/mood_journal.db")
    };
    for (File file : candidates) {
      try {
        if (file != null && file.exists()) {
          return SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY);
        }
      } catch (Exception ignored) {}
    }
    return null;
  }

  private static String today() {
    return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
  }

  private static String daysAgo(int days) {
    Calendar calendar = Calendar.getInstance();
    calendar.add(Calendar.DATE, -days);
    return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(calendar.getTime());
  }

  private static void close(Cursor cursor) {
    try {
      if (cursor != null) cursor.close();
    } catch (Exception ignored) {}
  }

  private static void close(SQLiteDatabase db) {
    try {
      if (db != null) db.close();
    } catch (Exception ignored) {}
  }
}
