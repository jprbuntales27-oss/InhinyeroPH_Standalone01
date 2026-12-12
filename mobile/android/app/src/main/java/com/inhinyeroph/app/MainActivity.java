package com.inhinyeroph.app;

import android.app.DownloadManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.webkit.CookieManager;
import android.webkit.URLUtil;
import android.widget.Toast;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        allowDownloads();
    }

    /**
     * Files sent in Connect (PDF, Office, DWG, APK…) are links the server answers as downloads. The app's WebView
     * ignores downloads on its own, so hand them to Android's download manager, with the member's session cookie
     * (the file links are private) and the same user agent. They land in Downloads with a notification.
     */
    private void allowDownloads() {
        bridge.getWebView().setDownloadListener((url, userAgent, contentDisposition, mimeType, length) -> {
            try {
                Uri uri = Uri.parse(url);
                String host = uri.getHost();
                if (!"https".equals(uri.getScheme()) || host == null
                        || !(host.equals("inhinyeroph.com") || host.equals("www.inhinyeroph.com"))) {
                    return; // only the site's own files
                }
                String name = URLUtil.guessFileName(url, contentDisposition, mimeType);
                DownloadManager.Request req = new DownloadManager.Request(uri)
                        .setMimeType(mimeType)
                        .addRequestHeader("User-Agent", userAgent)
                        .setTitle(name)
                        .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                // Android 10 and newer: the phone's Downloads folder, no permission needed. Android 8 and 9 would need
                // a storage permission for that, so there the file goes to the app's own download folder instead
                // (still opened from the download notification).
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                } else {
                    req.setDestinationInExternalFilesDir(MainActivity.this, Environment.DIRECTORY_DOWNLOADS, name);
                }
                String cookie = CookieManager.getInstance().getCookie(url);
                if (cookie != null) req.addRequestHeader("Cookie", cookie);
                DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                dm.enqueue(req);
                Toast.makeText(this, "Downloading " + name, Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(this, "The download could not start.", Toast.LENGTH_SHORT).show();
            }
        });
    }
}
