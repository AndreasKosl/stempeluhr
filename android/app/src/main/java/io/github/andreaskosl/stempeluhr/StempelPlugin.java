package io.github.andreaskosl.stempeluhr;

import android.Manifest;
import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;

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
