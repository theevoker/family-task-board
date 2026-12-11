package site.gamebywacht.familytasks.parents;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.webkit.HttpAuthHandler;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Toast;

public final class MainActivity extends Activity {
    static final String HOST = "parents.gamebywacht.site";
    static final String HOME = "https://" + HOST + "/";
    static final String PREFS = "parent_board";
    private static final int REQUEST_NOTIFICATIONS = 10;
    private SharedPreferences settings;
    private Button notifications;
    private boolean triedSavedPassword;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        settings = getSharedPreferences(PREFS, MODE_PRIVATE);
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        notifications = new Button(this);
        notifications.setOnClickListener(view -> toggleNotifications());
        layout.addView(notifications);
        WebView board = new WebView(this);
        board.getSettings().setJavaScriptEnabled(true);
        board.getSettings().setDomStorageEnabled(true);
        board.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri target = Uri.parse(url);
                return !"https".equals(target.getScheme()) || !HOST.equalsIgnoreCase(target.getHost());
            }

            @Override public void onReceivedHttpAuthRequest(WebView view, HttpAuthHandler handler, String host, String realm) {
                if (!HOST.equalsIgnoreCase(host)) {
                    handler.cancel();
                    return;
                }
                String saved = settings.getString("password", "");
                if (!triedSavedPassword && !saved.isEmpty()) {
                    triedSavedPassword = true;
                    handler.proceed("parents", saved);
                    return;
                }
                EditText field = new EditText(MainActivity.this);
                field.setSingleLine(true);
                field.setHint("סיסמת ההורים");
                field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
                new AlertDialog.Builder(MainActivity.this)
                    .setTitle("כניסה ללוח ההורים")
                    .setView(field)
                    .setPositiveButton("כניסה", (dialog, which) -> {
                        String password = field.getText().toString();
                        settings.edit().putString("password", password).apply();
                        handler.proceed("parents", password);
                    })
                    .setNegativeButton("ביטול", (dialog, which) -> handler.cancel())
                    .setOnCancelListener(dialog -> handler.cancel())
                    .show();
            }
        });
        layout.addView(board, new LinearLayout.LayoutParams(-1, 0, 1));
        setContentView(layout);
        board.loadUrl(HOME);
    }

    @Override public void onResume() {
        super.onResume();
        // Restart monitoring after a reboot or system stop when the app is opened again.
        if (settings.getBoolean("enabled", false) && canNotify()) {
            startForegroundService(new Intent(this, CompletionService.class));
        }
        updateButton();
    }

    private boolean canNotify() {
        return Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED;
    }

    private void toggleNotifications() {
        if (settings.getBoolean("enabled", false) && canNotify()) {
            settings.edit().putBoolean("enabled", false).remove("feed").remove("cursor").apply();
            stopService(new Intent(this, CompletionService.class));
            updateButton();
        } else if (!canNotify()) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
        } else {
            enableNotifications();
        }
    }

    private void enableNotifications() {
        settings.edit().putBoolean("enabled", true).apply();
        startForegroundService(new Intent(this, CompletionService.class));
        updateButton();
    }

    private void updateButton() {
        notifications.setText(settings.getBoolean("enabled", false) && canNotify()
            ? "כיבוי התראות" : "הפעלת התראות");
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        if (code != REQUEST_NOTIFICATIONS) return;
        if (canNotify()) enableNotifications();
        else Toast.makeText(this, "יש לאפשר התראות בהגדרות הטלפון", Toast.LENGTH_LONG).show();
    }
}
