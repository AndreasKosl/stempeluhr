package io.github.andreaskosl.stempeluhr;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import androidx.core.app.NotificationCompat;

/** Zeigt eine fällige Erinnerung an. */
public class ReminderReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context ctx, Intent intent) {
        int id = intent.getIntExtra("id", 0);
        if (id == 0) return;
        NotificationCompat.Builder b = Notifications.builder(ctx, Notifications.CH_REMIND,
                intent.getStringExtra("title"), intent.getStringExtra("text"))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH);
        Notifications.show(ctx, id, b);
    }
}
