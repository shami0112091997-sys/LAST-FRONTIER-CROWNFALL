package com.crownfall.stronghold;

import android.annotation.TargetApi;
import android.app.Activity;
import android.content.ComponentCallbacks2;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Single-activity WebView shell for the offline game.
 *
 * v240 root-cause fix: the v238/v239 game rewrite dropped the
 * window.__cfBoot flag that the old boot watchdog required, so 8 seconds
 * after every successful load the watchdog destroyed a WORKING game and
 * showed the dead "تعذّر بدء اللعبة" screen on the user's phone, while the
 * Chromium audit (which never simulated the watchdog) passed.
 *
 * New contract:
 *  - The page defines __cfBoot in <head> before the game script and sets
 *    booted=true only when init finished.
 *  - The watchdog NEVER kills a booted game, and never shows a dead screen
 *    first: on a genuine boot failure it automatically reloads in safe
 *    (lite) mode, then retries with backoff.
 *  - Renderer death recreates the WebView without a hard cap, with delay,
 *    escalating to safe mode. Progress lives in localStorage and survives.
 *  - The save is NEVER deleted and never offered for deletion.
 *  - Internal diagnostics (stage / last error / recoveries) are logged and
 *    shown small on the last-resort screen.
 */
public class MainActivity extends Activity {
    private static final String TAG = "Crownfall";
    private static final String GAME_URL = "file:///android_asset/www/index.html";
    private static final long WATCHDOG_MS = 9000;

    private WebView webView;
    private boolean destroyed;
    private boolean safeMode;
    private int rendererRecoveries;
    private int bootRetries;
    private String lastDiag = "init";
    private final Handler handler = new Handler(Looper.getMainLooper());

    private void immersive() {
        try {
            View decor = getWindow().getDecorView();
            if (decor == null) return;
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                WindowInsetsController controller = decor.getWindowInsetsController();
                if (controller != null) {
                    controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    controller.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    );
                }
            } else {
                decor.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                );
            }
        } catch (Throwable t) {
            Log.w(TAG, "immersive() failed", t);
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        startGame();
    }

    private String gameUrl() {
        return safeMode ? GAME_URL + "?safe=1" : GAME_URL;
    }

    /** Creates (or recreates) the WebView and loads the game. Never throws. */
    private void startGame() {
        destroyWebView();
        final WebView view;
        try {
            view = new WebView(this);
        } catch (Throwable t) {
            Log.e(TAG, "WebView creation failed", t);
            lastDiag = "webview-create:" + t;
            scheduleRetry("تعذّر تشغيل محرك الويب مؤقتاً، نعيد المحاولة تلقائياً…");
            return;
        }
        webView = view;
        try {
            view.setBackgroundColor(0xFF061017);
            view.setWebViewClient(new GameWebViewClient());
            view.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onConsoleMessage(ConsoleMessage message) {
                    if (message != null
                            && message.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                        lastDiag = "js:" + message.message();
                        Log.w(TAG, "JS console error: " + message.message()
                            + " (" + message.sourceId() + ":" + message.lineNumber() + ")");
                    }
                    return true;
                }
            });

            WebSettings s = view.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setAllowFileAccess(true);
            s.setAllowContentAccess(false);
            s.setAllowFileAccessFromFileURLs(false);
            s.setAllowUniversalAccessFromFileURLs(false);
            s.setBlockNetworkLoads(true);
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            s.setLoadsImagesAutomatically(true);
            s.setUseWideViewPort(true);
            s.setLoadWithOverviewMode(false);
            s.setMediaPlaybackRequiresUserGesture(false);
            s.setBuiltInZoomControls(false);
            s.setDisplayZoomControls(false);
            s.setSupportZoom(false);
            if (android.os.Build.VERSION.SDK_INT >= 26) {
                s.setSafeBrowsingEnabled(true);
            }
            WebView.setWebContentsDebuggingEnabled(false);

            setContentView(view);
            view.loadUrl(gameUrl());
            view.post(this::immersive);
        } catch (Throwable t) {
            Log.e(TAG, "WebView setup/load failed", t);
            lastDiag = "setup:" + t;
            destroyWebView();
            scheduleRetry("حدث خطأ أثناء تجهيز شاشة اللعب، نعيد المحاولة تلقائياً…");
        }
    }

    /**
     * Automatic recovery with backoff, escalating to safe mode.
     * No hard cap and no dead end: after several failures a friendly screen
     * offers one-tap safe retry. The save is never touched.
     */
    private void scheduleRetry(String message) {
        if (destroyed) return;
        bootRetries++;
        if (bootRetries >= 2) safeMode = true;
        long delay = Math.min(8000L, 600L * bootRetries);
        Log.w(TAG, "scheduleRetry #" + bootRetries + " safe=" + safeMode
            + " delay=" + delay + " diag=" + lastDiag);
        if (bootRetries > 6) {
            showRecoveryScreen(message);
            return;
        }
        handler.postDelayed(() -> {
            if (!destroyed) startGame();
        }, delay);
    }

    private class GameWebViewClient extends WebViewClient {
        private boolean shouldBlock(Uri uri) {
            if (uri == null) return true;
            String scheme = uri.getScheme();
            if ("file".equalsIgnoreCase(scheme)) {
                return !uri.toString().startsWith("file:///android_asset/");
            }
            return !"about".equalsIgnoreCase(scheme);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            return shouldBlock(request.getUrl());
        }

        @Override
        @SuppressWarnings("deprecation")
        public boolean shouldOverrideUrlLoading(WebView view, String url) {
            return shouldBlock(Uri.parse(url));
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            super.onPageFinished(view, url);
            view.post(MainActivity.this::immersive);
            // Boot watchdog (v240): only a genuine non-boot triggers an
            // automatic safe-mode reload. A booted game is never touched.
            handler.postDelayed(() -> {
                if (destroyed || webView != view) return;
                try {
                    view.evaluateJavascript(
                        "(function(){var b=window.__cfBoot;"
                            + "if(!b)return 'noboot';"
                            + "return (b.booted?'ok:':'no:')+b.stage+':'+(b.errors[0]||'')})()",
                        value -> {
                            if (destroyed || webView != view) return;
                            String v = value == null ? "" : value;
                            if (v.contains("ok:")) {
                                bootRetries = 0;
                                lastDiag = "booted " + v;
                                Log.i(TAG, "Boot watchdog OK " + v);
                                return;
                            }
                            lastDiag = "watchdog " + v;
                            Log.e(TAG, "Boot watchdog: not booted " + v
                                + " -> automatic safe-mode reload");
                            destroyWebView();
                            safeMode = true;
                            scheduleRetry("نبدأ اللعبة بالوضع الآمن الخفيف…");
                        });
                } catch (Throwable t) {
                    // evaluateJavascript itself failing must not kill the game.
                    Log.w(TAG, "Boot watchdog evaluate failed (ignored)", t);
                }
            }, WATCHDOG_MS);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request,
                                    WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (destroyed || request == null || !request.isForMainFrame()) return;
            lastDiag = "load:" + (error != null
                ? error.getErrorCode() + " " + error.getDescription() : "unknown");
            Log.e(TAG, "Main-frame load error: " + lastDiag);
            destroyWebView();
            scheduleRetry("تعذّر تحميل ملفات اللعبة، نعيد المحاولة تلقائياً…");
        }

        /**
         * Renderer process died (GPU/driver crash, low-memory kill, ...).
         * Recreate without a hard cap, with growing delay, escalating to
         * safe mode after the first death. localStorage progress survives.
         */
        @Override
        @TargetApi(26)
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            boolean crashed = detail != null && detail.didCrash();
            rendererRecoveries++;
            lastDiag = "renderer-gone crash=" + crashed + " count=" + rendererRecoveries;
            Log.e(TAG, "WebView renderer gone, didCrash=" + crashed
                + ", recoveries=" + rendererRecoveries);
            if (destroyed) return true;
            destroyWebView();
            if (rendererRecoveries >= 2) safeMode = true;
            long delay = Math.min(6000L, 500L * rendererRecoveries);
            handler.postDelayed(() -> {
                if (!destroyed) startGame();
            }, delay);
            return true;
        }
    }

    /** Last-resort friendly screen: safe retry only. Never deletes the save. */
    private void showRecoveryScreen(String message) {
        if (destroyed) return;
        try {
            LinearLayout root = new LinearLayout(this);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setGravity(Gravity.CENTER);
            root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            root.setBackgroundColor(0xFF0A2233);
            int pad = (int) (24 * getResources().getDisplayMetrics().density);
            root.setPadding(pad, pad, pad, pad);

            TextView crown = new TextView(this);
            crown.setText("👑");
            crown.setTextSize(48);
            crown.setGravity(Gravity.CENTER);
            root.addView(crown);

            TextView titleView = new TextView(this);
            titleView.setText("سنعيد تشغيل اللعبة بالوضع الآمن");
            titleView.setTextColor(Color.WHITE);
            titleView.setTextSize(21);
            titleView.setGravity(Gravity.CENTER);
            root.addView(titleView);

            TextView detailView = new TextView(this);
            detailView.setText(message + "\nتقدّمك محفوظ ولن يُحذف أبداً. "
                + "إذا تكرر الأمر، أغلق التطبيقات الأخرى لتوفير الذاكرة ثم تابع.");
            detailView.setTextColor(0xFFC9D7DC);
            detailView.setTextSize(15);
            detailView.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams detailParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            detailParams.topMargin = pad / 2;
            detailParams.bottomMargin = pad;
            root.addView(detailView, detailParams);

            Button retry = new Button(this);
            retry.setText("▶ متابعة بالوضع الآمن");
            retry.setOnClickListener(v -> {
                bootRetries = 0;
                safeMode = true;
                startGame();
            });
            root.addView(retry);

            TextView diag = new TextView(this);
            diag.setText("تشخيص: " + lastDiag
                + " • استرداد العرض: " + rendererRecoveries
                + " • محاولات: " + bootRetries);
            diag.setTextColor(0xFF8FB6C6);
            diag.setTextSize(11);
            diag.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams diagParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            diagParams.topMargin = pad / 2;
            root.addView(diag, diagParams);

            setContentView(root);
            root.post(this::immersive);
        } catch (Throwable t) {
            Log.e(TAG, "showRecoveryScreen failed", t);
            handler.postDelayed(() -> {
                if (!destroyed) startGame();
            }, 2000);
        }
    }

    private void destroyWebView() {
        WebView view = webView;
        webView = null;
        if (view == null) return;
        try {
            ViewGroup parent = (ViewGroup) view.getParent();
            if (parent != null) parent.removeView(view);
        } catch (Throwable ignored) {
        }
        try {
            view.stopLoading();
            view.setWebViewClient(null);
            view.setWebChromeClient(null);
            view.destroy();
        } catch (Throwable t) {
            Log.w(TAG, "WebView destroy failed", t);
        }
    }

    /** Low memory: ask the page to go lite instead of dying. */
    @Override
    public void onTrimMemory(int level) {
        super.onTrimMemory(level);
        if (level >= ComponentCallbacks2.TRIM_MEMORY_RUNNING_LOW && webView != null) {
            lastDiag = "trim-memory " + level;
            try {
                webView.evaluateJavascript(
                    "window.__cfSetLite&&window.__cfSetLite()", null);
            } catch (Throwable t) {
                Log.w(TAG, "lite-mode JS failed", t);
            }
        }
    }

    @Override
    public void onLowMemory() {
        super.onLowMemory();
        onTrimMemory(ComponentCallbacks2.TRIM_MEMORY_COMPLETE);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && webView != null) webView.post(this::immersive);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            try {
                webView.onResume();
            } catch (Throwable t) {
                Log.w(TAG, "WebView onResume failed", t);
            }
            webView.post(this::immersive);
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            try {
                webView.onPause();
            } catch (Throwable t) {
                Log.w(TAG, "WebView onPause failed", t);
            }
        }
        super.onPause();
    }

    @Override
    public void onBackPressed() {
        final WebView view = webView;
        if (view == null || destroyed) {
            super.onBackPressed();
            return;
        }
        final boolean[] handled = {false};
        handler.postDelayed(() -> {
            if (!handled[0] && !destroyed && webView == view) {
                MainActivity.super.onBackPressed();
            }
        }, 900);
        try {
            view.evaluateJavascript(
                "(function(){var sh=document.getElementById('sheet');"
                    + "if(sh&&sh.classList.contains('on')){sh.classList.remove('on');return 'closed';}"
                    + "return 'exit';})()",
                value -> {
                    handled[0] = true;
                    if (destroyed || webView != view) return;
                    if (value == null || value.contains("exit")) {
                        MainActivity.super.onBackPressed();
                    }
                });
        } catch (Throwable t) {
            Log.w(TAG, "Back-button JS failed", t);
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        handler.removeCallbacksAndMessages(null);
        destroyWebView();
        super.onDestroy();
    }
}
