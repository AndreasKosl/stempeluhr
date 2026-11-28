package io.github.andreaskosl.stempeluhr;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Was die native Seite ohne laufende App wissen muss – als JSON in SharedPreferences:
 * <ul>
 *   <li>{@code config}: letzter Snapshot aus Angular (Büros, Geofence-/Benachrichtigungs-Einstellungen, Soll je Tag)</li>
 *   <li>{@code running}: Spiegel der laufenden Arbeitszeit {start, place, eventId} oder leer</li>
 *   <li>{@code queue}: Stempel-Ereignisse, die Angular noch übernehmen muss</li>
 *   <li>{@code reminders}: geplante Erinnerungen (für Neustart des Geräts)</li>
 * </ul>
 * Die Daten der App selbst bleiben im localStorage der WebView; Angular ist die Quelle der Wahrheit.
 */
final class NativeState {
    private static final String PREFS = "stempel";
    private static final Object LOCK = new Object();

    private final SharedPreferences prefs;

    NativeState(Context ctx) {
        prefs = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    JSONObject config() {
        return obj("config");
    }

    void setConfig(JSONObject c) {
        prefs.edit().putString("config", c.toString()).apply();
    }

    /** @return {start, place, eventId} oder null */
    JSONObject running() {
        String s = prefs.getString("running", null);
        if (s == null || s.equals("null")) return null;
        try {
            return new JSONObject(s);
        } catch (JSONException e) {
            return null;
        }
    }

    void setRunning(JSONObject r) {
        prefs.edit().putString("running", r == null ? null : r.toString()).commit();
    }

    // ---- Warteschlange ----

    void enqueue(JSONObject event) {
        synchronized (LOCK) {
            JSONArray q = arr("queue");
            q.put(event);
            prefs.edit().putString("queue", q.toString()).commit();
        }
    }

    /**
     * Liefert alle offenen Ereignisse und leert die Warteschlange (atomar).
     * Die letzten Ereignisse bleiben unter {@code recent}, damit „Rückgängig“ auch nach der Übernahme funktioniert.
     */
    JSONArray takeQueue() {
        synchronized (LOCK) {
            JSONArray q = arr("queue");
            JSONArray recent = arr("recent");
            for (int i = 0; i < q.length(); i++) recent.put(q.opt(i));
            JSONArray trimmed = new JSONArray();
            for (int i = Math.max(0, recent.length() - 10); i < recent.length(); i++) trimmed.put(recent.opt(i));
            prefs.edit().remove("queue").putString("recent", trimmed.toString()).commit();
            return q;
        }
    }

    JSONArray peekQueue() {
        synchronized (LOCK) {
            return arr("queue");
        }
    }

    JSONArray recent() {
        return arr("recent");
    }

    boolean queueEmpty() {
        synchronized (LOCK) {
            return arr("queue").length() == 0;
        }
    }

    // ---- Erinnerungen ----

    JSONArray reminders() {
        return arr("reminders");
    }

    void setReminders(JSONArray r) {
        prefs.edit().putString("reminders", r.toString()).apply();
    }

    // ---- Geofence-Registrierung ----

    String fenceSignature() {
        return prefs.getString("fenceSig", "");
    }

    void setFenceSignature(String s) {
        prefs.edit().putString("fenceSig", s).apply();
    }

    String fenceStatus() {
        return prefs.getString("fenceStatus", "disabled");
    }

    void setFenceStatus(String s) {
        prefs.edit().putString("fenceStatus", s).apply();
    }

    private JSONObject obj(String key) {
        try {
            return new JSONObject(prefs.getString(key, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private JSONArray arr(String key) {
        try {
            return new JSONArray(prefs.getString(key, "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }
}
