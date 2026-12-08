package com.overhead.remote;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ComponentName;
import android.provider.Settings;
import android.widget.Toast;
import java.io.File;
import java.io.FileOutputStream;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.net.Uri;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.InputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLEncoder;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The Overhead remote for Android.
 * It finds the laptop on the Wi-Fi by itself (the laptop announces itself every 1.5 seconds),
 * then shows the same remote that the laptop serves, with a few things only an app can do:
 * the phone's volume buttons change the laptop's volume, Back closes sheets,
 * and "Share" from YouTube or any app sends the link to the wall.
 * Nothing runs after you leave the app.
 */
public class MainActivity extends Activity {
    private static final int BEACON_PORT = 41234;
    private static final int INK = 0xFF08080D;

    private WebView web;
    private FrameLayout root;
    private SharedPreferences prefs;
    private final Handler ui = new Handler(Looper.getMainLooper());

    private volatile boolean searching = false;
    private WifiManager.MulticastLock lock;
    private String base = null;          // http://ip:port of the laptop, when connected
    private boolean onRemote = false;    // the remote page is showing (not the connect page)
    private String pendingShare = null;
    static final String DEFAULT_APPS = "com.whatsapp,com.whatsapp.w4b,com.instagram.android,com.facebook.orca,org.telegram.messenger,com.snapchat.android,calls";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("overhead", MODE_PRIVATE);

        Window w = getWindow();
        w.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        w.setStatusBarColor(INK);
        w.setNavigationBarColor(INK);

        root = new FrameLayout(this);
        root.setBackgroundColor(INK);
        web = new WebView(this);
        web.setBackgroundColor(INK);
        root.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);
        fitSystemBars();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setAllowFileAccess(true);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setHapticFeedbackEnabled(false);
        web.addJavascriptInterface(new Bridge(), "OverheadApp");
        web.setWebChromeClient(new WebChromeClient());
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                String u = req.getUrl().toString();
                if (u.startsWith("file:") || (base != null && u.startsWith(base))) return false;
                openOutside(u);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                onRemote = url != null && url.startsWith("http");
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req.isForMainFrame() && req.getUrl().toString().startsWith("http")) {
                    ui.post(new Runnable() { public void run() { showConnect("lost"); } });
                }
            }
        });

        takeShare(getIntent());
        checkForUpdate();
        showConnect("start");
    }

    /* Keep the page clear of the status bar, the navigation bar and the keyboard. */
    private void fitSystemBars() {
        root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                int l, t, r, b;
                if (Build.VERSION.SDK_INT >= 30) {
                    android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    android.graphics.Insets ime = in.getInsets(WindowInsets.Type.ime());
                    l = bars.left; t = bars.top; r = bars.right; b = Math.max(bars.bottom, ime.bottom);
                } else {
                    l = in.getSystemWindowInsetLeft(); t = in.getSystemWindowInsetTop();
                    r = in.getSystemWindowInsetRight(); b = in.getSystemWindowInsetBottom();
                }
                v.setPadding(l, t, r, b);
                return in;
            }
        });
    }

    /* ---------- connecting ---------- */

    private void showConnect(String why) {
        onRemote = false;
        base = null;
        web.loadUrl("file:///android_asset/connect.html#" + why);
    }

    /** Called by the connect page once it has loaded. */
    private void autoConnect() {
        final String saved = prefs.getString("base", null);
        if (saved == null) { startSearch(); return; }
        js("ohState('checking')");
        new Thread(new Runnable() {
            public void run() {
                final boolean ok = probe(saved);
                ui.post(new Runnable() { public void run() { if (ok) loadRemote(saved); else startSearch(); } });
            }
        }).start();
    }

    private void manual(String typed) {
        String a = typed == null ? "" : typed.trim().replaceFirst("(?i)^https?://", "");
        int slash = a.indexOf('/');
        if (slash >= 0) a = a.substring(0, slash);
        if (a.isEmpty()) { js("ohManualFailed('Type the address shown on the wall')"); return; }
        if (!a.contains(":")) a = a + ":8080";
        final String b = "http://" + a;
        new Thread(new Runnable() {
            public void run() {
                final boolean ok = probe(b);
                ui.post(new Runnable() {
                    public void run() {
                        if (ok) loadRemote(b);
                        else js("ohManualFailed('No Overhead at that address. Check it, and that the phone is on the same Wi-Fi.')");
                    }
                });
            }
        }).start();
    }

    private boolean probe(String b) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(b + "/manifest.webmanifest").openConnection();
            c.setConnectTimeout(1800);
            c.setReadTimeout(1800);
            c.setUseCaches(false);
            if (c.getResponseCode() != 200) return false;
            InputStream in = c.getInputStream();
            byte[] buf = new byte[512];
            int n = in.read(buf);
            in.close();
            return n > 0 && new String(buf, 0, n, "UTF-8").contains("Overhead");
        } catch (Exception e) {
            return false;
        } finally {
            if (c != null) c.disconnect();
        }
    }

    private void loadRemote(String b) {
        stopSearch();
        base = b;
        prefs.edit().putString("base", b).apply();
        String url = b + "/";
        if (pendingShare != null) {
            try { url += "?url=" + URLEncoder.encode(pendingShare, "UTF-8"); } catch (Exception ignored) { }
            pendingShare = null;
        }
        web.loadUrl(url);
    }

    /* The laptop sends a small UDP message to the whole Wi-Fi every 1.5 seconds. */
    private void startSearch() {
        if (searching) return;
        searching = true;
        js("ohState('searching')");
        try {
            WifiManager wm = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) { lock = wm.createMulticastLock("overhead"); lock.setReferenceCounted(false); lock.acquire(); }
        } catch (Exception ignored) { }
        new Thread(new Runnable() {
            public void run() {
                DatagramSocket sock = null;
                try {
                    sock = new DatagramSocket(null);
                    sock.setReuseAddress(true);
                    sock.setBroadcast(true);
                    sock.bind(new InetSocketAddress(BEACON_PORT));
                    sock.setSoTimeout(1000);
                    byte[] buf = new byte[2048];
                    while (searching) {
                        try {
                            DatagramPacket p = new DatagramPacket(buf, buf.length);
                            sock.receive(p);
                            JSONObject j = new JSONObject(new String(p.getData(), 0, p.getLength(), "UTF-8"));
                            if (!"overhead".equals(j.optString("app"))) continue;
                            final String b = "http://" + p.getAddress().getHostAddress() + ":" + j.optInt("port", 8080);
                            searching = false;
                            ui.post(new Runnable() { public void run() { loadRemote(b); } });
                        } catch (SocketTimeoutException ignored) {
                        } catch (Exception ignored) { }
                    }
                } catch (Exception e) {
                    searching = false;
                    ui.post(new Runnable() { public void run() { js("ohState('nosocket')"); } });
                } finally {
                    if (sock != null) sock.close();
                }
            }
        }).start();
    }

    private void stopSearch() {
        searching = false;
        try { if (lock != null && lock.isHeld()) lock.release(); } catch (Exception ignored) { }
    }

    /* ---------- sharing a link from another app ---------- */

    private static final Pattern LINK = Pattern.compile("https?://\\S+");

    private void takeShare(Intent i) {
        if (i == null) return;
        String act = i.getAction(), type = i.getType();
        if (type != null && (type.startsWith("image/") || type.startsWith("video/"))) {
            java.util.ArrayList<Uri> uris = new java.util.ArrayList<>();
            if (Intent.ACTION_SEND.equals(act)) { Uri u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u != null) uris.add(u); }
            else if (Intent.ACTION_SEND_MULTIPLE.equals(act)) { java.util.ArrayList<Uri> l = i.getParcelableArrayListExtra(Intent.EXTRA_STREAM); if (l != null) uris.addAll(l); }
            if (!uris.isEmpty()) sendMedia(uris);
            i.setAction(null);
            return;
        }
        if (!Intent.ACTION_SEND.equals(act)) return;
        String text = i.getStringExtra(Intent.EXTRA_TEXT);
        if (text == null) return;
        Matcher m = LINK.matcher(text);
        if (!m.find()) return;
        pendingShare = m.group();
    }

    /* Photos and videos shared to Overhead go straight to the wall. */
    private void sendMedia(final java.util.List<Uri> uris) {
        final String base = prefs.getString("base", null), token = prefs.getString("token", null);
        if (base == null || token == null) { Toast.makeText(this, "Connect to the wall first, then share again", Toast.LENGTH_LONG).show(); return; }
        Toast.makeText(this, uris.size() == 1 ? "Sending to the wall" : "Sending " + uris.size() + " to the wall", Toast.LENGTH_SHORT).show();
        new Thread(new Runnable() { public void run() {
            int ok = 0;
            for (int n = 0; n < uris.size(); n++) {
                Uri u = uris.get(n); HttpURLConnection c = null;
                try {
                    String type = getContentResolver().getType(u); if (type == null) type = "image/jpeg";
                    boolean last = n == uris.size() - 1;
                    c = (HttpURLConnection) new URL(base + "/api/photo?token=" + URLEncoder.encode(token, "UTF-8") + "&show=" + (last ? "1" : "0")).openConnection();
                    c.setRequestMethod("POST"); c.setDoOutput(true); c.setConnectTimeout(5000); c.setReadTimeout(60000);
                    c.setRequestProperty("Content-Type", type); c.setChunkedStreamingMode(64 * 1024);
                    InputStream in = getContentResolver().openInputStream(u); java.io.OutputStream out = c.getOutputStream();
                    byte[] buf = new byte[64 * 1024]; int r; while ((r = in.read(buf)) > 0) out.write(buf, 0, r);
                    in.close(); out.close();
                    if (c.getResponseCode() == 200) ok++;
                } catch (Exception ignored) {
                } finally { if (c != null) c.disconnect(); }
            }
            final int done = ok;
            ui.post(new Runnable() { public void run() { Toast.makeText(MainActivity.this, done == uris.size() ? "On the wall" : done == 0 ? "Couldn't reach the wall" : done + " of " + uris.size() + " sent", Toast.LENGTH_SHORT).show(); } });
        } }).start();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        takeShare(intent);
        if (pendingShare != null && onRemote) {
            js("ohShare(" + JSONObject.quote(pendingShare) + ")");
            pendingShare = null;
        }
    }

    /* ---------- buttons ---------- */

    @Override
    public boolean onKeyDown(int code, KeyEvent e) {
        if (onRemote && prefs.getBoolean("volkeys", true) && (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN)) {
            js("window.ohVolume && ohVolume(" + (code == KeyEvent.KEYCODE_VOLUME_UP ? 1 : -1) + ")");
            return true;
        }
        return super.onKeyDown(code, e);
    }

    @Override
    public boolean onKeyUp(int code, KeyEvent e) {
        if (onRemote && prefs.getBoolean("volkeys", true) && (code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN)) return true;
        return super.onKeyUp(code, e);
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (!onRemote) { super.onBackPressed(); return; }
        web.evaluateJavascript("(window.ohBack && ohBack()) ? '1' : '0'", new android.webkit.ValueCallback<String>() {
            @Override
            public void onReceiveValue(String v) {
                if (!"\"1\"".equals(v)) finish();
            }
        });
    }

    /* ---------- nothing runs in the background ---------- */

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.resumeTimers();
        if (onRemote) js("window.ohWake && ohWake()");
    }

    @Override
    protected void onPause() {
        if (onRemote) js("window.ohSleep && ohSleep()");
        web.onPause();
        web.pauseTimers();
        super.onPause();
    }

    @Override
    protected void onStop() {
        stopSearch();
        super.onStop();
    }

    @Override
    protected void onStart() {
        super.onStart();
        if (!onRemote && base == null && web.getUrl() != null && web.getUrl().startsWith("file:")) startSearch();
    }

    @Override
    protected void onDestroy() {
        stopSearch();
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }

    /* ---------- updates ---------- */

    private static final String RELEASE = "https://github.com/evenkeeper/Overhead-remote/releases/download/android-latest/";

    private void checkForUpdate() {
        new Thread(new Runnable() {
            public void run() {
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(RELEASE + "version.json").openConnection();
                    c.setConnectTimeout(6000); c.setReadTimeout(6000); c.setUseCaches(false);
                    if (c.getResponseCode() != 200) return;
                    InputStream in = c.getInputStream(); byte[] b = new byte[2048]; int n = in.read(b); in.close();
                    final JSONObject j = new JSONObject(new String(b, 0, Math.max(0, n), "UTF-8"));
                    final int code = j.optInt("versionCode", 0);
                    if (code <= BuildConfig.VERSION_CODE || prefs.getInt("skipVersion", 0) == code) return;
                    final boolean stable = j.optInt("stable", 0) == 1 && BuildConfig.STABLE_KEY;
                    ui.post(new Runnable() { public void run() { offerUpdate(j.optString("versionName", ""), code, stable); } });
                } catch (Exception ignored) {
                } finally { if (c != null) c.disconnect(); }
            }
        }).start();
    }

    private void offerUpdate(String name, final int code, boolean stable) {
        if (isFinishing()) return;
        if (!stable) {
            new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
                .setTitle("A new version is out")
                .setMessage("This one can't update itself. Uninstall Overhead, then install the new version from the download page.")
                .setPositiveButton("Open the download page", (d, w) -> openOutside("https://github.com/evenkeeper/Overhead-remote/releases/tag/android-latest"))
                .setNegativeButton("Later", (d, w) -> prefs.edit().putInt("skipVersion", code).apply())
                .show();
            return;
        }
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle("Update ready")
            .setMessage("Version " + name + " of the Overhead remote is out. It downloads and installs in a few seconds.")
            .setPositiveButton("Update", (d, w) -> downloadUpdate())
            .setNegativeButton("Later", null)
            .show();
    }

    private void downloadUpdate() {
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            Toast.makeText(this, "Allow Overhead to install updates, then come back", Toast.LENGTH_LONG).show();
            try { startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); } catch (Exception ignored) { }
            return;
        }
        Toast.makeText(this, "Downloading the update", Toast.LENGTH_SHORT).show();
        new Thread(new Runnable() {
            public void run() {
                HttpURLConnection c = null;
                try {
                    File f = ApkProvider.apk(MainActivity.this); f.getParentFile().mkdirs();
                    c = (HttpURLConnection) new URL(RELEASE + BuildConfig.APK).openConnection();
                    c.setConnectTimeout(10000); c.setReadTimeout(30000);
                    InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f);
                    byte[] buf = new byte[16384]; int n; while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    out.close(); in.close();
                    ui.post(new Runnable() { public void run() {
                        Intent i = new Intent(Intent.ACTION_VIEW);
                        i.setDataAndType(Uri.parse("content://" + ApkProvider.AUTHORITY + "/Overhead-remote.apk"), "application/vnd.android.package-archive");
                        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        try { startActivity(i); } catch (Exception e) { Toast.makeText(MainActivity.this, "Couldn't open the installer", Toast.LENGTH_LONG).show(); }
                    } });
                } catch (Exception e) {
                    ui.post(new Runnable() { public void run() { Toast.makeText(MainActivity.this, "The update didn't download. Try again later.", Toast.LENGTH_LONG).show(); } });
                } finally { if (c != null) c.disconnect(); }
            }
        }).start();
    }

    /* ---------- phone notifications on the wall ---------- */

    private boolean notifyAccess() {
        String s = Settings.Secure.getString(getContentResolver(), "enabled_notification_listeners");
        return BuildConfig.NOTIFY && s != null && s.contains(new ComponentName(getPackageName(), "com.overhead.remote.NotifyService").flattenToString());
    }

    /* ---------- the sideways gamepad ---------- */

    @SuppressWarnings("deprecation")
    private void setLandscape(boolean on) {
        setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        Window w = getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = w.getInsetsController();
            if (c != null) {
                if (on) {
                    c.hide(WindowInsets.Type.systemBars());
                    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                } else {
                    c.show(WindowInsets.Type.systemBars());
                }
            }
        } else {
            View d = w.getDecorView();
            d.setSystemUiVisibility(on
                    ? View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    : View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    /* ---------- helpers ---------- */

    private void js(String code) {
        if (web != null) web.evaluateJavascript("try{" + code + "}catch(e){}", null);
    }

    private void openOutside(String u) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(u))); } catch (ActivityNotFoundException ignored) { }
    }

    private void vibrate(int ms) {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            int d = Math.max(1, Math.min(ms, 60));
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(d, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(d);
        } catch (Exception ignored) { }
    }

    /** What the pages can ask the app to do. */
    private class Bridge {
        @JavascriptInterface public void start() { ui.post(new Runnable() { public void run() { autoConnect(); } }); }
        @JavascriptInterface public void connect(final String address) { ui.post(new Runnable() { public void run() { manual(address); } }); }
        @JavascriptInterface public void search() { ui.post(new Runnable() { public void run() { stopSearch(); startSearch(); } }); }
        @JavascriptInterface public void forget() {
            ui.post(new Runnable() { public void run() { setLandscape(false); prefs.edit().remove("base").apply(); showConnect("forget"); } });
        }
        @JavascriptInterface public void vibrate(int ms) { MainActivity.this.vibrate(ms); }
        @JavascriptInterface public boolean volumeKeys() { return prefs.getBoolean("volkeys", true); }
        @JavascriptInterface public void setVolumeKeys(boolean on) { prefs.edit().putBoolean("volkeys", on).apply(); }
        @JavascriptInterface public String version() { return BuildConfig.VERSION_NAME; }
        @JavascriptInterface public void setToken(String t) { prefs.edit().putString("token", t).apply(); }
        @JavascriptInterface public boolean notifyAccess() { return MainActivity.this.notifyAccess(); }
        @JavascriptInterface public void openNotifyAccess() { ui.post(new Runnable() { public void run() { try { startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)); } catch (Exception e) { openOutside("https://support.google.com/android"); } } }); }
        @JavascriptInterface public boolean hasNotify() { return BuildConfig.NOTIFY; }
        @JavascriptInterface public boolean notifyOn() { return prefs.getBoolean("notify", false); }
        @JavascriptInterface public void setNotify(boolean on) { prefs.edit().putBoolean("notify", on).apply(); }
        @JavascriptInterface public String notifyApps() { return prefs.getString("notifyApps", DEFAULT_APPS); }
        @JavascriptInterface public void setNotifyApps(String csv) { prefs.edit().putString("notifyApps", csv).apply(); }
        @JavascriptInterface public boolean notifyText() { return prefs.getBoolean("notifyText", true); }
        @JavascriptInterface public void setNotifyText(boolean on) { prefs.edit().putBoolean("notifyText", on).apply(); }
        @JavascriptInterface public void checkUpdate() { prefs.edit().remove("skipVersion").apply(); checkForUpdate(); }
        @JavascriptInterface public void landscape(final boolean on) { ui.post(new Runnable() { public void run() { setLandscape(on); } }); }
    }
}
