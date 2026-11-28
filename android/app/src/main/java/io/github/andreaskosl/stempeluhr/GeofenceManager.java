package io.github.andreaskosl.stempeluhr;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.util.Log;

import androidx.core.content.ContextCompat;

import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingClient;
import com.google.android.gms.location.GeofencingRequest;
import com.google.android.gms.location.LocationServices;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** Registriert je Büro-Standort einen Geofence (Betreten + Verlassen) bei den Play-Diensten. */
final class GeofenceManager {
    private static final String TAG = "StempelGeofence";
    /** Kleinere Radien lösen unzuverlässig aus */
    private static final float MIN_RADIUS_M = 100f;

    private GeofenceManager() {}

    static PendingIntent pendingIntent(Context ctx) {
        Intent i = new Intent(ctx, GeofenceReceiver.class);
        // MUTABLE: die Play-Dienste hängen das Geofence-Ereignis als Extra an
        return PendingIntent.getBroadcast(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
    }

    /**
     * Gleicht die registrierten Geofences mit der Konfiguration ab.
     * @param force auch registrieren, wenn sich nichts geändert hat (nach Neustart/Update)
     */
    @SuppressLint("MissingPermission") // Berechtigungen werden unten selbst geprüft
    static void sync(Context ctx, boolean force) {
        NativeState state = new NativeState(ctx);
        JSONObject cfg = state.config();
        JSONObject geo = cfg.optJSONObject("geofence");
        JSONArray offices = cfg.optJSONArray("offices");
        boolean enabled = geo != null && geo.optBoolean("enabled") && offices != null && offices.length() > 0;
        String sig = enabled ? offices.toString() : "";
        if (!force && sig.equals(state.fenceSignature()) && !state.fenceStatus().startsWith("error")) return;

        GeofencingClient client = LocationServices.getGeofencingClient(ctx);
        client.removeGeofences(pendingIntent(ctx));
        state.setFenceSignature(sig);
        if (!enabled) {
            state.setFenceStatus("disabled");
            return;
        }
        if (!hasPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION)) {
            state.setFenceStatus("error: Standortzugriff fehlt");
            return;
        }
        if (!hasPermission(ctx, Manifest.permission.ACCESS_BACKGROUND_LOCATION)) {
            state.setFenceStatus("error: Standort „Immer zulassen“ fehlt");
            return;
        }

        List<Geofence> fences = new ArrayList<>();
        for (int i = 0; i < offices.length(); i++) {
            JSONObject o = offices.optJSONObject(i);
            if (o == null) continue;
            fences.add(new Geofence.Builder()
                .setRequestId(o.optString("id", "office" + i))
                .setCircularRegion(o.optDouble("lat"), o.optDouble("lon"), Math.max(MIN_RADIUS_M, (float) o.optDouble("radius", 150)))
                .setExpirationDuration(Geofence.NEVER_EXPIRE)
                .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER | Geofence.GEOFENCE_TRANSITION_EXIT)
                // akkuschonend; die Uhrzeit kommt aus dem auslösenden Standort, nicht aus der Zustellung
                .setNotificationResponsiveness(60_000)
                .build());
        }
        GeofencingRequest req = new GeofencingRequest.Builder()
            // kein ENTER beim Registrieren, wenn man schon im Büro ist (sonst stempelt jeder Neustart ein)
            .setInitialTrigger(0)
            .addGeofences(fences)
            .build();
        try {
            client.addGeofences(req, pendingIntent(ctx))
                .addOnSuccessListener(v -> state.setFenceStatus("active"))
                .addOnFailureListener(e -> {
                    Log.w(TAG, "addGeofences fehlgeschlagen", e);
                    state.setFenceStatus("error: " + e.getMessage());
                });
        } catch (SecurityException e) {
            state.setFenceStatus("error: " + e.getMessage());
        }
    }

    private static boolean hasPermission(Context ctx, String p) {
        return ContextCompat.checkSelfPermission(ctx, p) == PackageManager.PERMISSION_GRANTED;
    }
}
