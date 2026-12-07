package io.github.grenthoxha.emmaspace;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.NetworkInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

public class MainActivity extends Activity {
    private static final String APP_URL = "https://grenthoxha.github.io/emma-space/";
    private static final String ALLOWED_ORIGIN = "https://grenthoxha.github.io";
    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_CAMERA_PERMISSION = 1002;

    private WebView webView;
    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPermission;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            View decor = getWindow().getDecorView();
            decor.setSystemUiVisibility(decor.getSystemUiVisibility() | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
        }

        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(0xFFFBF5F7);

        webView = new WebView(this);
        webView.setBackgroundColor(0xFFFBF5F7);
        container.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        if (Build.VERSION.SDK_INT >= 30) {
            container.setOnApplyWindowInsetsListener((v, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                        android.view.WindowInsets.Type.systemBars() | android.view.WindowInsets.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return android.view.WindowInsets.CONSUMED;
            });
        }
        setContentView(container);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(false);
        settings.setSupportZoom(false);
        settings.setCacheMode(isOnline() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, false);

        webView.addJavascriptInterface(new DownloadBridge(), "EmmaAndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme();
                String host = uri.getHost();
                if ("https".equalsIgnoreCase(scheme) && host != null && (
                        host.equalsIgnoreCase("grenthoxha.github.io") ||
                        host.endsWith(".supabase.co") ||
                        host.equalsIgnoreCase("accounts.google.com")
                )) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception ignored) {
                }
                return true;
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    showOfflinePage();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = params.createIntent();
                    startActivityForResult(intent, REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    Toast.makeText(MainActivity.this, "Nuk u hap zgjedhësi i skedarëve.", Toast.LENGTH_SHORT).show();
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(PermissionRequest request) {
                Uri origin = request.getOrigin();
                if (origin == null || !ALLOWED_ORIGIN.equalsIgnoreCase(origin.getScheme() + "://" + origin.getHost())) {
                    request.deny();
                    return;
                }
                boolean needsCamera = false;
                for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                        needsCamera = true;
                        break;
                    }
                }
                if (!needsCamera) {
                    request.deny();
                    return;
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                        && checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                    if (pendingWebPermission != null) pendingWebPermission.deny();
                    pendingWebPermission = request;
                    requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA_PERMISSION);
                } else {
                    request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                }
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimeType, long contentLength) {
                String filename = URLUtil.guessFileName(url, contentDisposition, mimeType);
                if (url != null && url.startsWith("blob:")) {
                    String safeName = filename.replace("\\", "\\\\").replace("'", "\\'");
                    String safeMime = (mimeType == null ? "application/octet-stream" : mimeType).replace("'", "");
                    String js = "(async()=>{try{const r=await fetch('" + url.replace("'", "\\'") + "');" +
                            "const b=await r.blob();const fr=new FileReader();" +
                            "fr.onloadend=()=>{const data=String(fr.result||'');const i=data.indexOf(',');" +
                            "if(i>0)window.EmmaAndroidBridge.saveBase64File('" + safeName + "','" + safeMime + "',data.slice(i+1));};" +
                            "fr.readAsDataURL(b);}catch(e){}})();";
                    webView.evaluateJavascript(js, null);
                } else if (url != null && url.startsWith("data:")) {
                    int comma = url.indexOf(',');
                    if (comma > 0) {
                        saveBase64ToDownloads(filename, mimeType, url.substring(comma + 1));
                    }
                } else if (url != null) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (Exception ignored) {
                    }
                }
            }
        });

        SharedPreferences bootPrefs = getSharedPreferences(EmmaWidgetProvider.PREFS, Context.MODE_PRIVATE);
        if (bootPrefs.getInt("apk_version", 0) != 4) {
            webView.clearCache(true);
            bootPrefs.edit().putInt("apk_version", 4).apply();
        }

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(APP_URL);
        }
    }

    private boolean isOnline() {
        try {
            ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
            NetworkInfo info = cm != null ? cm.getActiveNetworkInfo() : null;
            return info != null && info.isConnected();
        } catch (Exception e) {
            return true;
        }
    }

    private void showOfflinePage() {
        String html = "<!doctype html><html lang='sq'><head><meta charset='utf-8'>" +
                "<meta name='viewport' content='width=device-width,initial-scale=1'>" +
                "<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#fbf5f7;color:#30252d;" +
                "font-family:sans-serif;padding:24px;text-align:center}button{margin-top:16px;padding:12px 22px;border:none;" +
                "border-radius:14px;background:#d66c8e;color:#fff;font-size:15px;font-weight:600}</style></head>" +
                "<body><div><h2>Emma’s Space</h2><p>Nuk ka lidhje me internetin për ngarkimin e parë.</p>" +
                "<button onclick=\"location.href='" + APP_URL + "'\">Provo përsëri</button></div></body></html>";
        webView.loadDataWithBaseURL(APP_URL, html, "text/html", "UTF-8", null);
    }

    private void saveBase64ToDownloads(String filename, String mimeType, String base64) {
        try {
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            String cleanName = (filename == null || filename.trim().isEmpty()) ? "emma-space-file" : filename.replaceAll("[\\\\/:*?\"<>|]", "_");
            String mime = (mimeType == null || mimeType.trim().isEmpty()) ? "application/octet-stream" : mimeType;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.Downloads.DISPLAY_NAME, cleanName);
                values.put(MediaStore.Downloads.MIME_TYPE, mime);
                values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IllegalStateException("MediaStore insert failed");
                try (OutputStream out = resolver.openOutputStream(uri)) {
                    if (out != null) out.write(data);
                }
            } else {
                File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                if (dir != null && !dir.exists()) dir.mkdirs();
                File outFile = new File(dir, cleanName);
                try (FileOutputStream out = new FileOutputStream(outFile)) {
                    out.write(data);
                }
            }
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "U ruajt te Downloads: " + cleanName, Toast.LENGTH_LONG).show());
        } catch (Exception e) {
            runOnUiThread(() -> Toast.makeText(MainActivity.this, "Skedari nuk u ruajt.", Toast.LENGTH_SHORT).show());
        }
    }

    private class DownloadBridge {
        @JavascriptInterface
        public void saveBase64File(String filename, String mimeType, String base64) {
            saveBase64ToDownloads(filename, mimeType, base64);
        }

        @JavascriptInterface
        public void updateWidget(String headline, String detail, String updatedAt) {
            try {
                String safeHead = headline == null ? "Emma’s Space" : headline.trim();
                String safeDetail = detail == null ? "" : detail.trim();
                String safeTime = updatedAt == null ? "Sot" : updatedAt.trim();
                if (safeHead.length() > 80) safeHead = safeHead.substring(0, 80);
                if (safeDetail.length() > 140) safeDetail = safeDetail.substring(0, 140);
                if (safeTime.length() > 24) safeTime = safeTime.substring(0, 24);
                getSharedPreferences(EmmaWidgetProvider.PREFS, Context.MODE_PRIVATE)
                        .edit()
                        .putString(EmmaWidgetProvider.KEY_HEADLINE, safeHead)
                        .putString(EmmaWidgetProvider.KEY_DETAIL, safeDetail)
                        .putString(EmmaWidgetProvider.KEY_UPDATED, safeTime)
                        .apply();
                EmmaWidgetProvider.refreshAll(MainActivity.this);
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode == REQ_FILE_CHOOSER && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
            return;
        }
        super.onActivityResult(requestCode, resultCode, data);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == REQ_CAMERA_PERMISSION && pendingWebPermission != null) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                pendingWebPermission.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            } else {
                pendingWebPermission.deny();
            }
            pendingWebPermission = null;
            return;
        }
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }
}
