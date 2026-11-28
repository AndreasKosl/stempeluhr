package io.github.andreaskosl.stempeluhr;

import android.Manifest;
import android.app.AlarmManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

import org.json.JSONArray;
import org.json.JSONObject;

import java.lang.ref.WeakReference;

/**
 * Brücke zwischen Angular und Android: Gerätekalender, Geofences, Erinnerungen.
 * Gegenstück in TypeScript: src/app/native/stempel.ts
 */
@CapacitorPlugin(
    name = "Stempel",
    permissions = {
        @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR }),
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "backgroundLocation", strings = { Manifest.permission.ACCESS_BACKGROUND_LOCATION }),
        @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }),
    }
)
public class StempelPlugin extends Plugin {
    private static WeakReference<StempelPlugin> instance = new WeakReference<>(null);

    @Override
    public void load() {
        instance = new WeakReference<>(this);
        Notifications.ensureChannels(getContext());
    }

    /** Aus den Receivern: neue Ereignisse liegen in der Warteschlange (nur wirksam, wenn die App läuft). */
    static void notifyPending() {
        StempelPlugin p = instance.get();
        if (p != null) p.notifyListeners("pendingEvents", new JSObject());
    }

    // ---- Snapshot aus Angular ----

    /**
     * Übernimmt Einstellungen, Büros, Soll je Tag, laufende Arbeitszeit und die genaue Erinnerungsliste.
     * Angular holt vorher die Warteschlange ab; liegt trotzdem noch etwas darin, ist der native Spiegel aktueller.
     */
    @PluginMethod
    public void configure(PluginCall call) {
        JSObject data = call.getData();
        NativeState state = new NativeState(getContext());
        JSONObject cfg = new JSONObject();
        try {
            for (String k : new String[] { "geofence", "offices", "notify", "days" }) {
                if (data.has(k)) cfg.put(k, data.get(k));
            }
        } catch (Exception e) {
            call.reject("Ungültige Konfiguration", e);
            return;
        }
        state.setConfig(cfg);
        if (state.queueEmpty()) {
            state.setRunning(data.optJSONObject("running"));
            JSONArray reminders = data.optJSONArray("reminders");
            ReminderScheduler.replace(getContext(), reminders != null ? reminders : new JSONArray());
        }
        GeofenceManager.sync(getContext(), false);
        call.resolve(status());
    }

    @PluginMethod
    public void takePendingEvents(PluginCall call) {
        JSArray events = new JSArray();
        JSONArray q = new NativeState(getContext()).takeQueue();
        for (int i = 0; i < q.length(); i++) events.put(q.opt(i));
        JSObject r = new JSObject();
        r.put("events", events);
        call.resolve(r);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    private JSObject status() {
        JSObject r = new JSObject();
        r.put("geofence", new NativeState(getContext()).fenceStatus());
        AlarmManager am = getContext().getSystemService(AlarmManager.class);
        r.put("exactAlarms", Build.VERSION.SDK_INT < Build.VERSION_CODES.S || am.canScheduleExactAlarms());
        return r;
    }

    private CalendarRepo calendar() {
        return new CalendarRepo(getContext().getContentResolver());
    }

    private boolean requireCalendar(PluginCall call) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) return true;
        call.reject("Kalenderzugriff nicht erlaubt", "PERMISSION");
        return false;
    }

    // ---- Kalender ----

    @PluginMethod
    public void listCalendars(PluginCall call) {
        if (!requireCalendar(call)) return;
        JSObject r = new JSObject();
        r.put("calendars", calendar().listCalendars());
        call.resolve(r);
    }

    @PluginMethod
    public void upsertAllDayEvent(PluginCall call) {
        if (!requireCalendar(call)) return;
        try {
            JSObject r = calendar().upsertAllDay(
                Long.parseLong(call.getString("calendarId", "0")),
                call.getString("eventId"),
                call.getString("title", ""),
                call.getString("description", ""),
                call.getString("start"),
                call.getString("end"),
                Boolean.TRUE.equals(call.getBoolean("adopt", true))
            );
            call.resolve(r);
        } catch (Exception e) {
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod
    public void deleteEvent(PluginCall call) {
        if (!requireCalendar(call)) return;
        JSObject r = new JSObject();
        r.put("deleted", calendar().delete(call.getString("eventId")));
        call.resolve(r);
    }

    // ---- Allgemein ----

    /** App-Info in den Systemeinstellungen (z. B. für „Standort: Immer zulassen“). */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getContext().getPackageName(), null));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
        call.resolve();
    }
}
