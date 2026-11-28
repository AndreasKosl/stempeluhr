package io.github.andreaskosl.stempeluhr;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingEvent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.UUID;

/**
 * Büro betreten → einstempeln (Zeitpunkt + Verzögerung „Weg zum Büro“),
 * Büro verlassen → ausstempeln (Zeitpunkt − Verzögerung „Weg zum Auto“).
 * Läuft auch bei geschlossener App: das Ereignis landet in der Warteschlange, Angular übernimmt es beim nächsten Öffnen.
 */
public class GeofenceReceiver extends BroadcastReceiver {
    private static final String TAG = "StempelGeofence";
    private static final long MIN = 60_000L;

    @Override
    public void onReceive(Context ctx, Intent intent) {
        GeofencingEvent ev = GeofencingEvent.fromIntent(intent);
        if (ev == null || ev.hasError()) {
            Log.w(TAG, "Geofence-Fehler: " + (ev != null ? ev.getErrorCode() : "kein Ereignis"));
            return;
        }
        NativeState state = new NativeState(ctx);
        JSONObject cfg = state.config();
        JSONObject geo = cfg.optJSONObject("geofence");
        if (geo == null || !geo.optBoolean("enabled")) return;

        Location loc = ev.getTriggeringLocation();
        long t = loc != null && loc.getTime() > 0 ? Math.min(loc.getTime(), System.currentTimeMillis()) : System.currentTimeMillis();
        String office = officeName(cfg, ev.getTriggeringGeofences());

        int transition = ev.getGeofenceTransition();
        if (transition == Geofence.GEOFENCE_TRANSITION_ENTER) onEnter(ctx, state, cfg, geo, t, office);
        else if (transition == Geofence.GEOFENCE_TRANSITION_EXIT) onExit(ctx, state, cfg, geo, t);
    }

    private void onEnter(Context ctx, NativeState state, JSONObject cfg, JSONObject geo, long t, String office) {
        if (state.running() != null) return; // läuft schon (manuell oder doppelter Auslöser)
        if (!inWindow(geo, t)) return;
        long at = t + geo.optInt("delayInMin", 0) * MIN;
        String id = UUID.randomUUID().toString();

        JSONObject e = event(id, "kommen", at);
        put(e, "place", "buero");
        put(e, "office", office);
        state.enqueue(e);

        JSONObject running = new JSONObject();
        put(running, "start", at);
        put(running, "place", "buero");
        put(running, "eventId", id);
        state.setRunning(running);

        ReminderScheduler.replace(ctx, ReminderScheduler.provisional(ctx, at));
        if (notifyEnabled(cfg)) {
            confirm(ctx, id, "Eingestempelt · " + clock(at), "Büro" + (office.isEmpty() ? "" : " (" + office + ")") + " – automatisch per Standort");
        }
        StempelPlugin.notifyPending();
    }

    private void onExit(Context ctx, NativeState state, JSONObject cfg, JSONObject geo, long t) {
        JSONObject running = state.running();
        // nur Büro-Tage beenden – sonst würde z. B. eine Fahrt am Büro vorbei Homeoffice ausstempeln
        if (running == null || !"buero".equals(running.optString("place"))) return;
        long start = running.optLong("start");
        long at = t - geo.optInt("delayOutMin", 0) * MIN;

        if (at <= start) {
            // kürzer im Büro als die Wege zusammen: vermutlich Fehlauslöser → Einstempeln zurücknehmen
            JSONObject e = event(UUID.randomUUID().toString(), "undo", t);
            put(e, "ref", running.optString("eventId"));
            state.enqueue(e);
            state.setRunning(null);
            ReminderScheduler.clear(ctx);
            if (notifyEnabled(cfg)) {
                Notifications.show(ctx, Notifications.ID_STAMP, Notifications.builder(ctx, Notifications.CH_STAMP,
                    "Einstempeln zurückgenommen", "Nur kurz im Büro – die Arbeitszeit ab " + clock(start) + " wurde verworfen."));
            }
            StempelPlugin.notifyPending();
            return;
        }

        String id = UUID.randomUUID().toString();
        JSONObject e = event(id, "gehen", at);
        put(e, "prevStart", start);
        put(e, "prevPlace", running.optString("place"));
        put(e, "prevEventId", running.optString("eventId"));
        state.enqueue(e);
        state.setRunning(null);
        ReminderScheduler.clear(ctx);
        if (notifyEnabled(cfg)) {
            confirm(ctx, id, "Ausgestempelt · " + clock(at), "Arbeitszeit " + clock(start) + "–" + clock(at) + " – automatisch per Standort");
        }
        StempelPlugin.notifyPending();
    }

    /** Wochentag und Uhrzeitfenster für automatisches Einstempeln */
    private static boolean inWindow(JSONObject geo, long t) {
        ZonedDateTime z = Instant.ofEpochMilli(t).atZone(ZoneId.systemDefault());
        int weekday = z.getDayOfWeek().getValue() - 1; // 0 = Montag, wie in der App
        JSONArray days = geo.optJSONArray("days");
        boolean dayOk = false;
        for (int i = 0; days != null && i < days.length(); i++) if (days.optInt(i, -1) == weekday) dayOk = true;
        if (!dayOk) return false;
        LocalTime from = ReminderScheduler.parseTime(geo.optString("inFrom", "00:00"));
        LocalTime until = ReminderScheduler.parseTime(geo.optString("inUntil", "23:59"));
        LocalTime now = z.toLocalTime();
        return !now.isBefore(from) && !now.isAfter(until);
    }

    private static boolean notifyEnabled(JSONObject cfg) {
        JSONObject n = cfg.optJSONObject("notify");
        return n == null || n.optBoolean("geofence", true);
    }

    /** Bestätigung mit „Rückgängig“ */
    private static void confirm(Context ctx, String eventId, String title, String text) {
        Intent undo = new Intent(ctx, NotificationActionReceiver.class).setAction(NotificationActionReceiver.ACTION_UNDO).putExtra("eventId", eventId);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, eventId.hashCode(), undo, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = Notifications.builder(ctx, Notifications.CH_STAMP, title, text)
            .addAction(0, "Rückgängig", pi);
        Notifications.show(ctx, Notifications.ID_STAMP, b);
    }

    private static String officeName(JSONObject cfg, List<Geofence> fences) {
        JSONArray offices = cfg.optJSONArray("offices");
        if (fences == null || fences.isEmpty() || offices == null) return "";
        String id = fences.get(0).getRequestId();
        for (int i = 0; i < offices.length(); i++) {
            JSONObject o = offices.optJSONObject(i);
            if (o != null && id.equals(o.optString("id"))) return o.optString("name", "");
        }
        return "";
    }

    static JSONObject event(String id, String type, long at) {
        JSONObject e = new JSONObject();
        put(e, "id", id);
        put(e, "type", type);
        put(e, "at", at);
        put(e, "createdAt", System.currentTimeMillis());
        return e;
    }

    static void put(JSONObject o, String k, Object v) {
        try {
            o.put(k, v);
        } catch (Exception ignored) {}
    }

    static String clock(long ms) {
        return Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm"));
    }
}
