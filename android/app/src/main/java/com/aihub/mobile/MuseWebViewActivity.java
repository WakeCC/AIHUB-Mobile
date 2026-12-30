package com.aihub.mobile;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;

public class MuseWebViewActivity extends AppCompatActivity {

    public static final String EXTRA_MODE = "mode";
    public static final String EXTRA_ACCOUNT_ID = "accountId";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_URL = "url";
    public static final String EXTRA_COOKIE = "cookie";

    public static final String MODE_LOGIN = "login";
    public static final String MODE_CHAT = "chat";

    public static final String RESULT_COOKIE = "cookie";

    private static final String MUSE_COOKIE_DOMAIN = "https://muse.ai";
    private static final String CHROME_MOBILE_UA =
            "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 "
                    + "(KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36";

    private WebView webView;
    private ProgressBar progressBar;
    private String mode = MODE_LOGIN;
    private String targetUrl = MUSE_COOKIE_DOMAIN;
    private ValueCallback<Uri[]> filePathCallback;

    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (filePathCallback == null) {
                    return;
                }
                Uri[] results = null;
                if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                    Intent data = result.getData();
                    if (data.getClipData() != null) {
                        int count = data.getClipData().getItemCount();
                        results = new Uri[count];
                        for (int i = 0; i < count; i++) {
                            results[i] = data.getClipData().getItemAt(i).getUri();
                        }
                    } else if (data.getData() != null) {
                        results = new Uri[]{data.getData()};
                    }
                }
                filePathCallback.onReceiveValue(results);
                filePathCallback = null;
            });

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Intent intent = getIntent();
        mode = intent.getStringExtra(EXTRA_MODE);
        if (mode == null) {
            mode = MODE_LOGIN;
        }
        String title = intent.getStringExtra(EXTRA_TITLE);
        if (title == null || title.trim().isEmpty()) {
            title = MODE_LOGIN.equals(mode) ? "登录 Muse 账号" : "Muse";
        }
        targetUrl = intent.getStringExtra(EXTRA_URL);
        if (targetUrl == null || targetUrl.trim().isEmpty()) {
            targetUrl = MUSE_COOKIE_DOMAIN;
        }
        String initialCookie = intent.getStringExtra(EXTRA_COOKIE);

        Window window = getWindow();
        if (window != null) {
            window.setStatusBarColor(Color.parseColor("#0F172A"));
        }

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.parseColor("#0F172A"));
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        root.addView(buildToolbar(title));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progressBar.setMax(100);
        progressBar.setProgress(0);
        progressBar.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(3)
        ));
        progressBar.setVisibility(View.GONE);
        root.addView(progressBar);

        webView = new WebView(this);
        LinearLayout.LayoutParams webParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1f
        );
        webView.setLayoutParams(webParams);
        root.addView(webView);

        setContentView(root);

        configureWebView();
        setupBackNavigation();
        prepareCookiesAndLoad(initialCookie);
    }

    private LinearLayout buildToolbar(String title) {
        LinearLayout toolbar = new LinearLayout(this);
        toolbar.setOrientation(LinearLayout.HORIZONTAL);
        toolbar.setGravity(Gravity.CENTER_VERTICAL);
        toolbar.setBackgroundColor(Color.parseColor("#0F172A"));
        toolbar.setPadding(dp(12), dp(8), dp(12), dp(8));
        toolbar.setLayoutParams(new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                dp(52)
        ));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            toolbar.setElevation(dp(4));
        }

        if (MODE_LOGIN.equals(mode)) {
            TextView titleView = new TextView(this);
            titleView.setText(title);
            titleView.setTextColor(Color.WHITE);
            titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            titleView.setTypeface(null, Typeface.BOLD);
            titleView.setSingleLine(true);
            titleView.setEllipsize(TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                    0,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    1f
            );
            titleView.setLayoutParams(titleParams);
            toolbar.addView(titleView);

            TextView cancelBtn = createToolbarButton("取消", "#94A3B8", "#1E293B", false);
            LinearLayout.LayoutParams cancelParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT
            );
            cancelParams.setMarginEnd(dp(8));
            cancelBtn.setLayoutParams(cancelParams);
            cancelBtn.setOnClickListener(v -> {
                setResult(RESULT_CANCELED);
                finish();
            });
            toolbar.addView(cancelBtn);

            TextView doneBtn = createToolbarButton("✓ 完成登录", "#FFFFFF", "#10B981", true);
            doneBtn.setOnClickListener(v -> finishWithCookies());
            toolbar.addView(doneBtn);
        } else {
            TextView backBtn = createToolbarButton("← 返回", "#E2E8F0", "#1E293B", false);
            backBtn.setOnClickListener(v -> finishWithCookies());
            toolbar.addView(backBtn);

            TextView titleView = new TextView(this);
            titleView.setText(title);
            titleView.setTextColor(Color.WHITE);
            titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
            titleView.setTypeface(null, Typeface.BOLD);
            titleView.setGravity(Gravity.CENTER);
            titleView.setSingleLine(true);
            titleView.setEllipsize(TextUtils.TruncateAt.END);
            LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
                    0,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                    1f
            );
            titleParams.setMarginStart(dp(8));
            titleParams.setMarginEnd(dp(8));
            titleView.setLayoutParams(titleParams);
            toolbar.addView(titleView);

            TextView refreshBtn = createToolbarButton("↻ 刷新", "#E2E8F0", "#1E293B", false);
            refreshBtn.setOnClickListener(v -> {
                if (webView != null) {
                    webView.reload();
                }
            });
            toolbar.addView(refreshBtn);
        }

        return toolbar;
    }

    private TextView createToolbarButton(String label, String textColor, String bgColor, boolean bold) {
        TextView btn = new TextView(this);
        btn.setText(label);
        btn.setTextColor(Color.parseColor(textColor));
        btn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        if (bold) {
            btn.setTypeface(null, Typeface.BOLD);
        }
        btn.setPadding(dp(12), dp(6), dp(12), dp(6));

        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.parseColor(bgColor));
        bg.setCornerRadius(dp(8));
        btn.setBackground(bg);

        btn.setClickable(true);
        btn.setFocusable(true);
        return btn;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setUserAgentString(CHROME_MOBILE_UA);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setSupportMultipleWindows(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            cookieManager.setAcceptThirdPartyCookies(webView, true);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return false;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                if (progressBar == null) {
                    return;
                }
                if (newProgress >= 100) {
                    progressBar.setVisibility(View.GONE);
                } else {
                    progressBar.setVisibility(View.VISIBLE);
                    progressBar.setProgress(newProgress);
                }
            }

            @Override
            public boolean onShowFileChooser(
                    WebView webView,
                    ValueCallback<Uri[]> filePathCallback,
                    FileChooserParams fileChooserParams
            ) {
                if (MuseWebViewActivity.this.filePathCallback != null) {
                    MuseWebViewActivity.this.filePathCallback.onReceiveValue(null);
                }
                MuseWebViewActivity.this.filePathCallback = filePathCallback;

                Intent chooserIntent;
                try {
                    chooserIntent = fileChooserParams.createIntent();
                } catch (Exception e) {
                    chooserIntent = new Intent(Intent.ACTION_GET_CONTENT);
                    chooserIntent.addCategory(Intent.CATEGORY_OPENABLE);
                    chooserIntent.setType("*/*");
                }
                try {
                    fileChooserLauncher.launch(chooserIntent);
                    return true;
                } catch (Exception e) {
                    MuseWebViewActivity.this.filePathCallback = null;
                    return false;
                }
            }
        });
    }

    private void prepareCookiesAndLoad(String initialCookie) {
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.removeAllCookies(removed -> {
            if (MODE_CHAT.equals(mode) && initialCookie != null && !initialCookie.trim().isEmpty()) {
                String[] parts = initialCookie.split(";");
                for (String raw : parts) {
                    String pair = raw.trim();
                    if (!pair.isEmpty()) {
                        cookieManager.setCookie(MUSE_COOKIE_DOMAIN, pair);
                        if (!MUSE_COOKIE_DOMAIN.equals(targetUrl)) {
                            cookieManager.setCookie(targetUrl, pair);
                        }
                    }
                }
            }
            cookieManager.flush();
            webView.post(() -> webView.loadUrl(targetUrl));
        });
    }

    private void setupBackNavigation() {
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                    return;
                }
                if (MODE_CHAT.equals(mode)) {
                    finishWithCookies();
                } else {
                    setResult(RESULT_CANCELED);
                    finish();
                }
            }
        });
    }

    private void finishWithCookies() {
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.flush();
        String cookies = cookieManager.getCookie(MUSE_COOKIE_DOMAIN);
        Intent data = new Intent();
        data.putExtra(RESULT_COOKIE, cookies != null ? cookies : "");
        setResult(RESULT_OK, data);
        finish();
    }

    private int dp(int value) {
        return Math.round(TypedValue.applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value,
                getResources().getDisplayMetrics()
        ));
    }

    @Override
    protected void onDestroy() {
        if (filePathCallback != null) {
            filePathCallback.onReceiveValue(null);
            filePathCallback = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
