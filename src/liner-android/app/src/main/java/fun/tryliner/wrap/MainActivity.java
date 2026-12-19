package fun.tryliner.wrap;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.Intent;
import android.graphics.Color;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.SslErrorHandler;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

public class MainActivity extends Activity {

    private WebView webView;
    private AlertDialog checkDialog;
    private WebView checkWebView;
    private boolean checkFallbackTried;
    private String mobileJs = "";
    private Object backCallback;

    private String readAsset(String name) {
        try (java.io.InputStream in = getAssets().open(name)) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) out.write(buffer, 0, read);
            return out.toString("UTF-8");
        } catch (Exception e) {
            return "";
        }
    }

    public class AndroidBridge {

        @JavascriptInterface
        public void verify(String action) {
            final String safeAction = action == null || action.isEmpty() ? "login" : action;
            runOnUiThread(() -> startHumanCheck(safeAction));
        }

        @JavascriptInterface
        public void checkSolved() {
            runOnUiThread(() -> {
                closeHumanCheck();
                notifyCheck("ok");
            });
        }

        @JavascriptInterface
        public void checkFailed(String code) {
            runOnUiThread(() -> closeHumanCheck());
        }

        @JavascriptInterface
        public void media(String json) {
            if (PlayerService.instance != null) {
                PlayerService.instance.update(json);
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            new LocalServer(getAssets()).start();
        } catch (Exception e) {
            // the WebView shows its own error page
        }

        mobileJs = readAsset("www/mobile.js");

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    android.view.View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | android.view.View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | android.view.View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }

        webView = new WebView(this);
        cookies.setAcceptThirdPartyCookies(webView, true);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        webView.addJavascriptInterface(new AndroidBridge(), "LinerAndroid");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null && url.startsWith("http://127.0.0.1:")) view.clearHistory();
                if (!mobileJs.isEmpty()) view.evaluateJavascript(mobileJs, null);
                try {
                    view.resumeTimers();
                } catch (Exception ignored) {
                }
                view.evaluateJavascript(
                        "(function(){if(window.__linerReportMedia)window.__linerReportMedia();})()", null);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !(url.startsWith("http://127.0.0.1:") || url.startsWith("https://"));
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
            }
        });

        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(Color.BLACK);
        container.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(container);
        webView.setBackgroundColor(Color.BLACK);
        container.setOnApplyWindowInsetsListener((view, insets) -> {
            int top;
            int bottom;
            int left;
            int right;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                top = bars.top;
                bottom = bars.bottom;
                left = bars.left;
                right = bars.right;
            } else {
                top = insets.getSystemWindowInsetTop();
                bottom = insets.getSystemWindowInsetBottom();
                left = insets.getSystemWindowInsetLeft();
                right = insets.getSystemWindowInsetRight();
            }
            ViewGroup.LayoutParams params = webView.getLayoutParams();
            if (params instanceof FrameLayout.LayoutParams) {
                FrameLayout.LayoutParams frame = (FrameLayout.LayoutParams) params;
                if (frame.leftMargin != left || frame.topMargin != top
                        || frame.rightMargin != right || frame.bottomMargin != bottom) {
                    frame.setMargins(left, top, right, bottom);
                    webView.setLayoutParams(frame);
                }
            }
            return insets;
        });
        webView.loadUrl("http://127.0.0.1:" + LocalServer.PORT + "/");
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            backCallback = (OnBackInvokedCallback) this::handleBack;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT, (OnBackInvokedCallback) backCallback);
        }

        PlayerService.webView = webView;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            startForegroundService(new Intent(this, PlayerService.class));
        } else {
            startService(new Intent(this, PlayerService.class));
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 1);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void startHumanCheck(String action) {
        if (checkDialog != null && checkDialog.isShowing()) return;

        checkFallbackTried = false;
        checkWebView = new WebView(this);
        CookieManager.getInstance().setAcceptThirdPartyCookies(checkWebView, true);

        WebSettings settings = checkWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        checkWebView.setWebChromeClient(new WebChromeClient());
        checkWebView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                view.evaluateJavascript(PageBridge.CHECK_JS, null);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame() || checkFallbackTried) return;
                checkFallbackTried = true;
                String proxied = "http://127.0.0.1:" + LocalServer.PORT + "/v1/auth/verify?action=" + action;
                view.loadUrl(proxied);
            }

            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                handler.cancel();
            }
        });

        FrameLayout holder = new FrameLayout(this);
        holder.setBackgroundColor(Color.BLACK);
        int screenHeight = getResources().getDisplayMetrics().heightPixels;
        holder.addView(checkWebView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, Math.round(screenHeight * 0.55f)));

        checkDialog = new AlertDialog.Builder(this)
                .setTitle("Cloudflare")
                .setMessage("Przejdź weryfikację, żeby dalej się zalogować.")
                .setView(holder)
                .setNegativeButton("Anuluj", (DialogInterface dialog, int which) -> {
                    notifyCheck(null);
                })
                .setOnDismissListener(dialog -> {
                    if (checkWebView != null) {
                        checkWebView.destroy();
                        checkWebView = null;
                    }
                })
                .create();
        checkDialog.show();
        checkWebView.loadUrl("https://api.tryliner.fun/v1/auth/verify?action=" + action);
    }

    private void closeHumanCheck() {
        if (checkDialog != null && checkDialog.isShowing()) {
            checkDialog.dismiss();
        }
        checkDialog = null;
    }

    private void notifyCheck(String token) {
        if (webView == null) return;
        String value = token == null ? "null" : "'" + token + "'";
        webView.evaluateJavascript(
                "(function(){var r=window.__linerNativeCheck;if(typeof r==='function'){r(" + value + ");}})()", null);
    }

    @Override
    public void onBackPressed() {
        handleBack();
    }

    private void handleBack() {
        if (checkDialog != null && checkDialog.isShowing()) {
            checkDialog.dismiss();
            notifyCheck(null);
            return;
        }
        if (webView == null) {
            moveTaskToBack(true);
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return String(window.__linerBack?window.__linerBack():false);}catch(e){return 'false';}})()",
                value -> {
                    if ("\"true\"".equals(value)) return;
                    if (!isFinishing() && !isDestroyed()) moveTaskToBack(true);
                });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView == null) return;
        try {
            webView.onResume();
            webView.resumeTimers();
        } catch (Exception ignored) {
        }
        webView.evaluateJavascript(
                "(function(){if(window.__linerReportMedia)window.__linerReportMedia();})()", null);
        PlayerService.refresh();
        webView.postDelayed(() -> {
            if (webView != null) {
                webView.evaluateJavascript(
                        "(function(){if(window.__linerReportMedia)window.__linerReportMedia();})()", null);
            }
        }, 350);
    }

    @Override
    protected void onStop() {
        super.onStop();
        // keep the hidden WebView's timers alive so background playback and the
        // Now Bar next/previous keep working while the app is in the background
        if (webView != null) {
            try {
                webView.resumeTimers();
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    protected void onDestroy() {
        if (backCallback != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback((OnBackInvokedCallback) backCallback);
            backCallback = null;
        }
        closeHumanCheck();
        if (PlayerService.webView == webView) PlayerService.webView = null;
        if (isFinishing()) {
            stopService(new Intent(this, PlayerService.class));
            // closing the app (back to home or swiped from recents) must stop the
            // foreground service, the media session and the WebView for good
            PlayerService.quitProcessSoon();
        }
        if (webView != null) webView.destroy();
        super.onDestroy();
    }
}
