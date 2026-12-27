package com.crownfall.stronghold;

import android.annotation.TargetApi;
import android.app.Activity;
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
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Single-activity WebView shell for the offline game.
 *
 * Hardening (v216): the pre-v215 build could show the splash and then close
 * silently on a real phone. A JS exception cannot close an Android activity;
 * the plausible native causes are a WebView renderer-process crash, a missing
 * or disabled WebView provider, or a main-frame load failure. Every one of
 * those paths now recovers in place or shows a clear Arabic error screen with
 * retry / reset-save options instead of exiting without explanation.
 */
public class MainActivity extends Activity {
    private static final String TAG = "Crownfall";
    private static final String GAME_URL = "file:///android_asset/www/index.html";
    private static final int MAX_RENDERER_RECOVERIES = 2;

    private WebView webView;
    private boolean destroyed;
    private int rendererRecoveries;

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

    /** Creates (or recreates) the WebView and loads the game. Never throws. */
    private void startGame() {
        destroyWebView();
        final WebView view;
        try {
            view = new WebView(this);
        } catch (Throwable t) {
            Log.e(TAG, "WebView creation failed", t);
            showNativeError(
                "⚠️ تعذّر تشغيل محرك الويب على هذا الجهاز.",
                "قد يكون مكوّن Android System WebView معطّلاً أو قيد التحديث. "
                    + "فعّله أو حدّثه من متجر Play ثم أعد المحاولة.");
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
            view.loadUrl(GAME_URL);
            view.post(this::immersive);
        } catch (Throwable t) {
            Log.e(TAG, "WebView setup/load failed", t);
            destroyWebView();
            showNativeError(
                "⚠️ تعذّر تحميل اللعبة.",
                "حدث خطأ أثناء تجهيز شاشة اللعب. أعد المحاولة، وإذا تكرر الخطأ "
                    + "جرّب حذف الحفظ المحلي من الزر أدناه.");
        }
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
            // Boot watchdog: if the game script never finished booting
            // (e.g. parse death on an old WebView), surface the native
            // recovery screen instead of leaving a dead splash forever.
            new Handler(Looper.getMainLooper()).postDelayed(() -> {
                if (destroyed || webView != view) return;
                try {
                    view.evaluateJavascript(
                        "(window.__cfBoot&&window.__cfBoot.booted)?'ok':'no'",
                        value -> {
                            if (destroyed || webView != view) return;
                            if (value == null || !value.contains("ok")) {
                                Log.e(TAG, "Boot watchdog: game script did not boot");
                                destroyWebView();
                                showNativeError(
                                    "⚠️ تعذّر بدء اللعبة على هذا الجهاز.",
                                    "قد يحتاج مكوّن Android System WebView إلى تحديث من متجر Play. "
                                        + "حدّثه ثم أعد المحاولة، أو احذف الحفظ المحلي من الزر أدناه.");
                            }
                        });
                } catch (Throwable t) {
                    Log.w(TAG, "Boot watchdog failed", t);
                }
            }, 8000);
        }

        @Override
        public void onReceivedError(WebView view, WebResourceRequest request,
                                    WebResourceError error) {
            super.onReceivedError(view, request, error);
            if (destroyed || request == null || !request.isForMainFrame()) return;
            Log.e(TAG, "Main-frame load error: "
                + (error != null ? error.getErrorCode() + " " + error.getDescription() : "unknown"));
            destroyWebView();
            showNativeError(
                "⚠️ تعذّر تحميل ملفات اللعبة.",
                "أعد المحاولة. إذا تكرر الخطأ، أعد تثبيت اللعبة من Google Play.");
        }

        /**
         * The renderer process died (GPU/driver crash, low-memory kill, ...).
         * Without this override Android kills the whole app process, which is
         * exactly the "splash, then the game closed" symptom. Recreate the
         * WebView a bounded number of times; progress is in localStorage and
         * survives, because only the renderer died, not the storage.
         */
        @Override
        @TargetApi(26)
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            boolean crashed = detail != null && detail.didCrash();
            Log.e(TAG, "WebView renderer gone, didCrash=" + crashed
                + ", recoveries so far=" + rendererRecoveries);
            if (destroyed) return true;
            destroyWebView();
            if (rendererRecoveries < MAX_RENDERER_RECOVERIES) {
                rendererRecoveries++;
                startGame();
            } else {
                showNativeError(
                    "⚠️ توقف محرك عرض اللعبة مراراً على هذا الجهاز.",
                    "أعد المحاولة، وأغلق التطبيقات الأخرى لتوفير الذاكرة. "
                        + "إذا استمرت المشكلة، جرّب حذف الحفظ المحلي من الزر أدناه "
                        + "(سيبدأ تقدمك من جديد).");
            }
            return true;
        }
    }

    /** Native Arabic error screen with retry and optional save reset. */
    private void showNativeError(String title, String detail) {
        if (destroyed) return;
        try {
            LinearLayout root = new LinearLayout(this);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setGravity(Gravity.CENTER);
            root.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            root.setBackgroundColor(0xFF061017);
            int pad = (int) (24 * getResources().getDisplayMetrics().density);
            root.setPadding(pad, pad, pad, pad);

            TextView titleView = new TextView(this);
            titleView.setText(title);
            titleView.setTextColor(Color.WHITE);
            titleView.setTextSize(20);
            titleView.setGravity(Gravity.CENTER);
            root.addView(titleView);

            TextView detailView = new TextView(this);
            detailView.setText(detail);
            detailView.setTextColor(0xFFC9D7DC);
            detailView.setTextSize(15);
            detailView.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams detailParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            detailParams.topMargin = pad / 2;
            detailParams.bottomMargin = pad;
            root.addView(detailView, detailParams);

            Button retry = new Button(this);
            retry.setText("إعادة المحاولة");
            retry.setOnClickListener(v -> {
                rendererRecoveries = 0;
                startGame();
            });
            root.addView(retry);

            Button reset = new Button(this);
            reset.setText("حذف الحفظ المحلي وإعادة المحاولة");
            final boolean[] armed = {false};
            reset.setOnClickListener(v -> {
                if (!armed[0]) {
                    armed[0] = true;
                    reset.setText("تأكيد حذف الحفظ؟ سيبدأ تقدمك من جديد");
                    return;
                }
                try {
                    WebStorage.getInstance().deleteAllData();
                } catch (Throwable t) {
                    Log.w(TAG, "deleteAllData failed", t);
                }
                rendererRecoveries = 0;
                startGame();
            });
            LinearLayout.LayoutParams resetParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            resetParams.topMargin = pad / 2;
            root.addView(reset, resetParams);

            setContentView(root);
            root.post(this::immersive);
        } catch (Throwable t) {
            Log.e(TAG, "showNativeError failed", t);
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
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (!handled[0] && !destroyed && webView == view) {
                // Renderer hung/dead: never trap the user behind Back.
                MainActivity.super.onBackPressed();
            }
        }, 900);
        try {
            view.evaluateJavascript(
                "(function(){if(window.__fpsBack&&window.__fpsBack())return 'closed';"
                    + "var du=document.getElementById('duel');"
                    + "if(du&&du.classList.contains('show')){var r=document.getElementById('duelRetreat');if(r)r.click();else du.classList.remove('show');return 'closed';}"
                    + "var it=document.getElementById('interior');"
                    + "if(it&&it.classList.contains('show')){var c=document.getElementById('inClose');if(c)c.click();else it.classList.remove('show');return 'closed';}"
                    + "var cs=document.getElementById('cfSet');"
                    + "if(cs&&cs.classList.contains('show')){var sc=document.getElementById('cfSetClose');if(sc)sc.click();else cs.classList.remove('show');return 'closed';}"
                    + "var so=document.getElementById('storyOverlay');"
                    + "if(so&&so.classList.contains('show')){var sk=document.getElementById('storySkip');if(sk)sk.click();else so.classList.remove('show');return 'closed';}"
                    + "var o=document.getElementById('overlay');"
                    + "if(o&&getComputedStyle(o).display!=='none'){o.style.display='none';return 'closed';}"
                    + "var d=document.getElementById('drawer');"
                    + "if(d&&d.classList.contains('open')){d.classList.remove('open');return 'closed';}"
                    + "return 'exit';})()",
                value -> {
                    handled[0] = true;
                    if (destroyed || webView != view) return;
                    if (value == null || value.contains("exit")) {
                        if (view.canGoBack()) view.goBack();
                        else MainActivity.super.onBackPressed();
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
        destroyWebView();
        super.onDestroy();
    }
}
