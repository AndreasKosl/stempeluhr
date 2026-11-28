package io.github.andreaskosl.stempeluhr;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract.Calendars;
import android.provider.CalendarContract.Events;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;

import java.time.LocalDate;
import java.time.ZoneOffset;

/**
 * Ganztägige Termine im Gerätekalender (CalendarContract). Google-Kalender auf dem Gerät
 * synchronisiert sie selbst mit dem Konto – eine OAuth-Anmeldung ist nicht nötig.
 */
final class CalendarRepo {
    private final ContentResolver cr;

    CalendarRepo(ContentResolver cr) {
        this.cr = cr;
    }

    /** Alle Kalender, in die geschrieben werden darf. */
    JSArray listCalendars() {
        JSArray out = new JSArray();
        String[] proj = {
            Calendars._ID,
            Calendars.CALENDAR_DISPLAY_NAME,
            Calendars.ACCOUNT_NAME,
            Calendars.CALENDAR_COLOR,
            Calendars.IS_PRIMARY,
        };
        String sel = Calendars.CALENDAR_ACCESS_LEVEL + " >= " + Calendars.CAL_ACCESS_CONTRIBUTOR + " AND " + Calendars.VISIBLE + " = 1";
        try (Cursor c = cr.query(Calendars.CONTENT_URI, proj, sel, null, Calendars.ACCOUNT_NAME + ", " + Calendars.CALENDAR_DISPLAY_NAME)) {
            while (c != null && c.moveToNext()) {
                JSObject o = new JSObject();
                o.put("id", String.valueOf(c.getLong(0)));
                o.put("name", c.getString(1));
                o.put("account", c.getString(2));
                o.put("color", String.format("#%06X", 0xFFFFFF & c.getInt(3)));
                o.put("primary", c.getInt(4) == 1);
                out.put(o);
            }
        }
        return out;
    }

    /**
     * Legt einen ganztägigen Termin an oder aktualisiert ihn.
     * Ist die Event-ID unbekannt (z. B. in Google gelöscht) und {@code adopt} gesetzt, wird ein vorhandener
     * Termin mit gleichem Titel und Datum übernommen statt ein Duplikat anzulegen.
     * @param start erster Tag (YYYY-MM-DD)
     * @param endExclusive Tag nach dem letzten Tag (YYYY-MM-DD)
     * @return {eventId, action: created|updated|adopted}
     */
    JSObject upsertAllDay(long calendarId, String eventId, String title, String description, String start, String endExclusive, boolean adopt) {
        long dtStart = utcMidnight(start);
        long dtEnd = utcMidnight(endExclusive);
        ContentValues v = new ContentValues();
        v.put(Events.CALENDAR_ID, calendarId);
        v.put(Events.TITLE, title);
        v.put(Events.DESCRIPTION, description);
        v.put(Events.DTSTART, dtStart);
        v.put(Events.DTEND, dtEnd);
        v.put(Events.ALL_DAY, 1);
        v.put(Events.EVENT_TIMEZONE, "UTC");
        v.put(Events.AVAILABILITY, Events.AVAILABILITY_FREE);

        JSObject r = new JSObject();
        Long existing = eventId != null && !eventId.isEmpty() ? liveEvent(Long.parseLong(eventId), calendarId) : null;
        if (existing == null && adopt) existing = findAllDay(calendarId, title, dtStart, dtEnd);
        if (existing != null) {
            cr.update(ContentUris.withAppendedId(Events.CONTENT_URI, existing), v, null, null);
            r.put("eventId", String.valueOf(existing));
            r.put("action", String.valueOf(existing).equals(eventId) ? "updated" : "adopted");
            return r;
        }
        Uri uri = cr.insert(Events.CONTENT_URI, v);
        if (uri == null) throw new IllegalStateException("Termin konnte nicht angelegt werden");
        r.put("eventId", String.valueOf(ContentUris.parseId(uri)));
        r.put("action", "created");
        return r;
    }

    /** @return true, wenn ein Termin gelöscht wurde (fehlende Termine sind kein Fehler) */
    boolean delete(String eventId) {
        if (eventId == null || eventId.isEmpty()) return false;
        try {
            return cr.delete(ContentUris.withAppendedId(Events.CONTENT_URI, Long.parseLong(eventId)), null, null) > 0;
        } catch (NumberFormatException e) {
            return false; // alte Google-API-ID aus der PWA-Zeit
        }
    }

    /** Event-ID, wenn der Termin noch existiert, nicht gelöscht ist und im Zielkalender liegt. */
    private Long liveEvent(long id, long calendarId) {
        String[] proj = { Events._ID };
        String sel = Events._ID + " = ? AND " + Events.CALENDAR_ID + " = ? AND " + Events.DELETED + " = 0";
        try (Cursor c = cr.query(Events.CONTENT_URI, proj, sel, new String[] { String.valueOf(id), String.valueOf(calendarId) }, null)) {
            return c != null && c.moveToFirst() ? c.getLong(0) : null;
        }
    }

    private Long findAllDay(long calendarId, String title, long dtStart, long dtEnd) {
        String[] proj = { Events._ID };
        String sel = Events.CALENDAR_ID + " = ? AND " + Events.TITLE + " = ? AND " + Events.DTSTART + " = ? AND "
            + Events.DTEND + " = ? AND " + Events.ALL_DAY + " = 1 AND " + Events.DELETED + " = 0";
        String[] args = { String.valueOf(calendarId), title, String.valueOf(dtStart), String.valueOf(dtEnd) };
        try (Cursor c = cr.query(Events.CONTENT_URI, proj, sel, args, null)) {
            return c != null && c.moveToFirst() ? c.getLong(0) : null;
        }
    }

    /** Ganztägige Termine liegen laut CalendarContract auf Mitternacht UTC. */
    private static long utcMidnight(String isoDate) {
        return LocalDate.parse(isoDate).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli();
    }
}
