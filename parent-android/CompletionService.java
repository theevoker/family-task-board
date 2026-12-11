package site.gamebywacht.familytasks.parents;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.IBinder;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public final class CompletionService extends Service {
    private static final String MONITOR = "monitor";
    private static final String COMPLETIONS = "completions";
    private static final int MONITOR_ID = 1;
    private ScheduledExecutorService worker;
    private NotificationManager notifications;
    private SharedPreferences settings;
    private PendingIntent openBoard;
    private String status;

    @Override public void onCreate() {
        super.onCreate();
        settings = getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE);
        notifications = getSystemService(NotificationManager.class);
        notifications.createNotificationChannel(new NotificationChannel(
            MONITOR, "מעקב אחר המשימות", NotificationManager.IMPORTANCE_LOW));
        notifications.createNotificationChannel(new NotificationChannel(
            COMPLETIONS, "משימות שבוצעו", NotificationManager.IMPORTANCE_DEFAULT));
        openBoard = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (!settings.getBoolean("enabled", false)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (worker == null) {
            status = "מתחבר ללוח ההורים";
            startForeground(MONITOR_ID, monitorNotification(status));
            worker = Executors.newSingleThreadScheduledExecutor();
            worker.scheduleWithFixedDelay(this::poll, 0, 15, TimeUnit.SECONDS);
        }
        return START_STICKY;
    }

    private Notification monitorNotification(String message) {
        return new Notification.Builder(this, MONITOR)
            .setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("התראות מהלוח המשפחתי")
            .setContentText(message).setOngoing(true).setOnlyAlertOnce(true)
            .setContentIntent(openBoard).build();
    }

    private void status(String message) {
        if (!Thread.currentThread().isInterrupted() && !message.equals(status)) {
            status = message;
            notifications.notify(MONITOR_ID, monitorNotification(message));
        }
    }

    private void poll() {
        HttpURLConnection connection = null;
        try {
            if (!settings.getBoolean("enabled", false)) return;
            String feed = settings.getString("feed", "");
            long cursor = settings.getLong("cursor", 0);
            URL endpoint = new URL(MainActivity.HOME + "api/completions?after=" + cursor
                + "&feed=" + URLEncoder.encode(feed, "UTF-8"));
            connection = (HttpURLConnection) endpoint.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(6000);
            connection.setReadTimeout(6000);
            String password = settings.getString("password", "");
            if (!password.isEmpty()) {
                String auth = Base64.encodeToString(("parents:" + password).getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
                connection.setRequestProperty("Authorization", "Basic " + auth);
            }
            int response = connection.getResponseCode();
            if (response == 401) {
                status("יש להתחבר שוב ללוח ההורים");
                return;
            }
            if (response != 200) {
                status(response == 404 ? "נדרש לעדכן את שרת המשימות" : "החיבור לשרת נכשל");
                return;
            }
            StringBuilder body = new StringBuilder();
            try (BufferedReader reader = new BufferedReader(new InputStreamReader(connection.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = reader.readLine()) != null) body.append(line);
            }
            JSONObject result = new JSONObject(body.toString());
            String currentFeed = result.getString("feedId");
            if (Thread.currentThread().isInterrupted() || !settings.getBoolean("enabled", false)) return;
            JSONArray events = result.getJSONArray("events");
            if (!currentFeed.equals(feed)) {
                settings.edit().putString("feed", currentFeed).putLong("cursor", result.getLong("latest")).apply();
            } else {
                for (int i = 0; i < events.length(); i++) {
                    JSONObject event = events.getJSONObject(i);
                    long id = event.getLong("id");
                    Notification completion = new Notification.Builder(this, COMPLETIONS)
                        .setSmallIcon(android.R.drawable.ic_popup_reminder)
                        .setContentTitle(event.getString("name") + ": המשימה הושלמה")
                        .setContentText(event.getString("title"))
                        .setVisibility(Notification.VISIBILITY_PRIVATE)
                        .setWhen(event.getLong("completedAt")).setShowWhen(true)
                        .setAutoCancel(true).setContentIntent(openBoard).build();
                    notifications.notify(currentFeed + ":" + id, 2, completion);
                    settings.edit().putLong("cursor", id).apply();
                }
            }
            status("מעקב פעיל");
        } catch (Exception error) {
            status("אין חיבור לשרת. ננסה שוב אוטומטית");
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    @Override public IBinder onBind(Intent intent) { return null; }

    @Override public void onDestroy() {
        if (worker != null) worker.shutdownNow();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
