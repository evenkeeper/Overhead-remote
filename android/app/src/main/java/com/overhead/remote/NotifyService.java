package com.overhead.remote;

import android.app.Notification;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Sends the notifications you choose (WhatsApp, Instagram and so on) to the wall.
 * Android runs this only after you turn on notification access for Overhead.
 * Each notification is one small message to the laptop on your Wi-Fi; nothing else is kept or sent anywhere.
 */
public class NotifyService extends NotificationListenerService {
    static final String DEFAULT_APPS = "com.whatsapp,com.whatsapp.w4b,com.instagram.android,com.facebook.orca,org.telegram.messenger,com.snapchat.android,calls";
    private String lastKey = "";
    private long lastAt = 0;

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        try {
            SharedPreferences p = getSharedPreferences("overhead", MODE_PRIVATE);
            if (!p.getBoolean("notify", false)) return;
            final String base = p.getString("base", null), token = p.getString("token", null);
            if (base == null || token == null) return;
            Notification n = sbn.getNotification();
            if (n == null || (n.flags & Notification.FLAG_GROUP_SUMMARY) != 0) return;
            String pkg = sbn.getPackageName();
            boolean call = Notification.CATEGORY_CALL.equals(n.category);
            String apps = "," + p.getString("notifyApps", DEFAULT_APPS) + ",";
            if (!(apps.contains("," + pkg + ",") || (call && apps.contains(",calls,")))) return;
            if (!call && (n.flags & Notification.FLAG_ONGOING_EVENT) != 0) return;
            Bundle ex = n.extras;
            String title = str(ex.getCharSequence(Notification.EXTRA_TITLE));
            String text = str(ex.getCharSequence(Notification.EXTRA_BIG_TEXT));
            if (text.isEmpty()) text = str(ex.getCharSequence(Notification.EXTRA_TEXT));
            if (title.isEmpty() && text.isEmpty()) return;
            if (!p.getBoolean("notifyText", true)) text = call ? "Calling" : "New message";
            String key = pkg + "|" + title + "|" + text;
            long now = System.currentTimeMillis();
            if (key.equals(lastKey) && now - lastAt < 4000) return;
            lastKey = key; lastAt = now;
            String label = pkg;
            try { PackageManager pm = getPackageManager(); ApplicationInfo ai = pm.getApplicationInfo(pkg, 0); label = String.valueOf(pm.getApplicationLabel(ai)); } catch (Exception ignored) { }
            final JSONObject j = new JSONObject();
            j.put("token", token); j.put("pkg", call ? "calls" : pkg); j.put("app", label);
            j.put("title", cut(title, 80)); j.put("text", cut(text, 240));
            new Thread(new Runnable() { public void run() { post(base + "/api/notify", j.toString()); } }).start();
        } catch (Exception ignored) { }
    }

    private static String str(CharSequence c) { return c == null ? "" : c.toString().trim(); }
    private static String cut(String s, int n) { return s.length() > n ? s.substring(0, n - 1) + "…" : s; }

    private static void post(String url, String body) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(2500); c.setReadTimeout(2500); c.setDoOutput(true);
            c.setRequestMethod("POST"); c.setRequestProperty("Content-Type", "application/json");
            OutputStream o = c.getOutputStream(); o.write(body.getBytes("UTF-8")); o.close();
            c.getResponseCode();
        } catch (Exception ignored) {
        } finally { if (c != null) c.disconnect(); }
    }
}
