package io.github.andreaskosl.stempeluhr;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.UUID;

/** „Rückgängig“ in der Stempel-Bestätigung. */
public class NotificationActionReceiver extends BroadcastReceiver {
    static final String ACTION_UNDO = "io.github.andreaskosl.stempeluhr.UNDO";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (!ACTION_UNDO.equals(intent.getAction())) return;
        String ref = intent.getStringExtra("eventId");
        if (ref == null) return;
        NativeState state = new NativeState(ctx);
        JSONObject target = findEvent(state, ref);

        JSONObject e = GeofenceReceiver.event(UUID.randomUUID().toString(), "undo", System.currentTimeMillis());
        GeofenceReceiver.put(e, "ref", ref);
        state.enqueue(e);

        // Spiegel der laufenden Arbeitszeit zurückdrehen
        JSONObject running = state.running();
        if (running != null && ref.equals(running.optString("eventId"))) {
            // Einstempeln zurückgenommen
            state.setRunning(null);
            ReminderScheduler.clear(ctx);
        } else if (target != null && "gehen".equals(target.optString("type"))) {
            // Ausstempeln zurückgenommen → läuft wieder
            JSONObject r = new JSONObject();
            GeofenceReceiver.put(r, "start", target.optLong("prevStart"));
            GeofenceReceiver.put(r, "place", target.optString("prevPlace", "buero"));
            GeofenceReceiver.put(r, "eventId", target.optString("prevEventId"));
            state.setRunning(r);
            ReminderScheduler.replace(ctx, ReminderScheduler.provisional(ctx, target.optLong("prevStart")));
        }
        Notifications.cancel(ctx, Notifications.ID_STAMP);
        StempelPlugin.notifyPending();
    }

    /** Ereignis in der Warteschlange oder dem Verlauf der zuletzt gestempelten Ereignisse */
    private static JSONObject findEvent(NativeState state, String id) {
        for (JSONArray list : new JSONArray[] { state.peekQueue(), state.recent() }) {
            for (int i = 0; i < list.length(); i++) {
                JSONObject o = list.optJSONObject(i);
                if (o != null && id.equals(o.optString("id"))) return o;
            }
        }
        return null;
    }
}
