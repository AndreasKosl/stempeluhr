package io.github.andreaskosl.stempeluhr;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/** Benachrichtigungskanäle und -bau. */
final class Notifications {
    static final String CH_STAMP = "stempeln";
    static final String CH_REMIND = "erinnerungen";

    /** feste IDs: Bestätigung des automatischen Stempelns */
    static final int ID_STAMP = 1;

    private Notifications() {}

    static void ensureChannels(Context ctx) {
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        NotificationChannel stamp = new NotificationChannel(CH_STAMP, "Automatisch gestempelt", NotificationManager.IMPORTANCE_DEFAULT);
        stamp.setDescription("Bestätigung, wenn beim Betreten oder Verlassen des Büros gestempelt wurde");
        NotificationChannel remind = new NotificationChannel(CH_REMIND, "Erinnerungen", NotificationManager.IMPORTANCE_HIGH);
        remind.setDescription("Sollzeit erreicht, Pausen, vergessenes Ausstempeln");
        nm.createNotificationChannel(stamp);
        nm.createNotificationChannel(remind);
    }

    /** Tippen öffnet die App */
    static PendingIntent openApp(Context ctx) {
        Intent i = new Intent(ctx, MainActivity.class);
        i.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, 0, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    static NotificationCompat.Builder builder(Context ctx, String channel, String title, String text) {
        ensureChannels(ctx);
        return new NotificationCompat.Builder(ctx, channel)
            .setSmallIcon(R.drawable.ic_stat_stempeluhr)
            .setColor(0xFF0061A4)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(openApp(ctx))
            .setAutoCancel(true);
    }

    @SuppressLint("MissingPermission") // geprüft in der ersten Zeile
    static void show(Context ctx, int id, NotificationCompat.Builder b) {
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        NotificationManagerCompat.from(ctx).notify(id, b.build());
    }

    static void cancel(Context ctx, int id) {
        NotificationManagerCompat.from(ctx).cancel(id);
    }
}
