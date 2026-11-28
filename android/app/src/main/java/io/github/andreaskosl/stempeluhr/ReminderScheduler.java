package io.github.andreaskosl.stempeluhr;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * Plant Erinnerungen als exakte Alarme. Angular liefert die genaue Liste (inkl. eingetragener Pausen);
 * stempelt der Geofence bei geschlossener App ein, berechnet {@link #provisional} eine vorläufige Liste,
 * die beim nächsten Öffnen der App ersetzt wird.
 */
final class ReminderScheduler {
    // feste IDs – identisch in src/app/core/reminders.ts
    static final int TARGET = 101;
    static final int BREAK_6 = 102;
    static final int BREAK_9 = 103;
    static final int FORGOT = 104;

    private ReminderScheduler() {}

    /** Ersetzt alle geplanten Erinnerungen durch {@code list} ([{id, at, title, text}]). */
    static void replace(Context ctx, JSONArray list) {
        NativeState state = new NativeState(ctx);
        cancelAll(ctx, state.reminders());
        JSONArray kept = new JSONArray();
        long now = System.currentTimeMillis();
        for (int i = 0; i < list.length(); i++) {
            JSONObject r = list.optJSONObject(i);
            if (r == null || r.optLong("at") <= now) continue;
            schedule(ctx, r);
            kept.put(r);
        }
        state.setReminders(kept);
    }

    static void clear(Context ctx) {
        replace(ctx, new JSONArray());
    }

    /** Nach Geräte-Neustart: Alarme gehen verloren und werden aus den gespeicherten Daten neu gesetzt. */
    static void restore(Context ctx) {
        replace(ctx, new NativeState(ctx).reminders());
    }

    /**
     * Vorläufige Erinnerungen nach automatischem Einstempeln um {@code start}.
     * Nutzt Soll/bereits gearbeitete Zeit/Pausen des Tages aus dem letzten Angular-Snapshot.
     */
    static JSONArray provisional(Context ctx, long start) {
        JSONObject cfg = new NativeState(ctx).config();
        JSONObject notify = cfg.optJSONObject("notify");
        JSONArray out = new JSONArray();
        if (notify == null) return out;
        ZoneId zone = ZoneId.systemDefault();
        LocalDate day = Instant.ofEpochMilli(start).atZone(zone).toLocalDate();
        JSONObject days = cfg.optJSONObject("days");
        JSONObject d = days != null ? days.optJSONObject(day.toString()) : null;
        int targetMin = d != null ? d.optInt("targetMin") : 0;
        int workedMin = d != null ? d.optInt("workedMin") : 0;
        int pauseMin = d != null ? d.optInt("pauseMin") : 0;
        long min = 60_000L;

        if (notify.optBoolean("target") && targetMin > workedMin) {
            add(out, TARGET, start + (targetMin - workedMin) * min, "Sollzeit erreicht",
                "Heute " + hm(targetMin) + " h gearbeitet – Feierabend!");
        }
        if (notify.optBoolean("breaks")) {
            if (pauseMin < 30 && workedMin < 360) {
                add(out, BREAK_6, start + (360 - workedMin) * min, "Zeit für eine Pause",
                    "6 Stunden gearbeitet – ab 6 h sind 30 Minuten Pause vorgeschrieben.");
            }
            if (pauseMin < 45 && workedMin < 540) {
                add(out, BREAK_9, start + (540 - workedMin) * min, "Pause nachholen",
                    "9 Stunden gearbeitet – ab 9 h sind 45 Minuten Pause vorgeschrieben.");
            }
        }
        if (notify.optBoolean("forgot")) {
            LocalTime t = parseTime(notify.optString("forgotAt", "20:00"));
            long at = ZonedDateTime.of(day, t, zone).toInstant().toEpochMilli();
            if (at > start) {
                add(out, FORGOT, at, "Noch eingestempelt",
                    "Die Arbeitszeit läuft seit " + GeofenceReceiver.clock(start) + " – vergessen auszustempeln?");
            }
        }
        return out;
    }

    private static void add(JSONArray out, int id, long at, String title, String text) {
        JSONObject r = new JSONObject();
        try {
            r.put("id", id).put("at", at).put("title", title).put("text", text);
        } catch (Exception ignored) {}
        out.put(r);
    }

    private static PendingIntent intent(Context ctx, int id, JSONObject r) {
        Intent i = new Intent(ctx, ReminderReceiver.class);
        if (r != null) {
            i.putExtra("id", id);
            i.putExtra("title", r.optString("title"));
            i.putExtra("text", r.optString("text"));
        }
        return PendingIntent.getBroadcast(ctx, id, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void schedule(Context ctx, JSONObject r) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        int id = r.optInt("id");
        PendingIntent pi = intent(ctx, id, r);
        long at = r.optLong("at");
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms()) {
            am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        } else {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }

    private static void cancelAll(Context ctx, JSONArray list) {
        AlarmManager am = ctx.getSystemService(AlarmManager.class);
        for (int i = 0; i < list.length(); i++) {
            JSONObject r = list.optJSONObject(i);
            if (r != null) am.cancel(intent(ctx, r.optInt("id"), null));
        }
    }

    static String hm(int minutes) {
        return String.format(java.util.Locale.GERMANY, "%d:%02d", minutes / 60, minutes % 60);
    }

    static LocalTime parseTime(String s) {
        try {
            return LocalTime.parse(s);
        } catch (Exception e) {
            return LocalTime.of(20, 0);
        }
    }
}
