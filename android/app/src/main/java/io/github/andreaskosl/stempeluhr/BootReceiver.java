package io.github.andreaskosl.stempeluhr;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Geofences und Alarme überleben weder Neustart noch App-Update – hier werden sie neu gesetzt. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        String a = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) return;
        GeofenceManager.sync(ctx, true);
        ReminderScheduler.restore(ctx);
    }
}
