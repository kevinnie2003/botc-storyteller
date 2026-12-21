package com.tridentbotc.app;

import android.net.Uri;
import android.os.Bundle;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.IOException;
import java.io.InputStream;
import java.util.Map;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        bridge.setWebViewClient(new TridentWebViewClient(bridge));
    }

    /**
     * 网页是多页面的（web/ 的四个 index.html，主网站几个网址也各有一份）。
     * Capacitor 默认把没有扩展名的路径都给根目录的 index.html，这里改成先找这个目录自己的 index.html，
     * 比如 /grimoire/ → grimoire/index.html、/library/ → library/index.html、/privacy → privacy.html。
     * 改的是请求的网址，交回给 Capacitor 自己读文件，这样 html 里照样会加上 Capacitor 的脚本
     */
    static class TridentWebViewClient extends BridgeWebViewClient {
        private final Bridge bridge;

        TridentWebViewClient(Bridge bridge) {
            super(bridge);
            this.bridge = bridge;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String path = url.getPath();
            if (path != null && !path.equals("/") && !path.contains("..") && bridge.getHost().equals(url.getHost())) {
                String last = url.getLastPathSegment();
                if (last == null || !last.contains(".")) {
                    String dir = path.endsWith("/") ? path : path + "/";
                    String file = exists(dir + "index.html") ? dir + "index.html"
                        : exists(stripSlash(path) + ".html") ? stripSlash(path) + ".html" : null;
                    if (file != null) {
                        Uri routed = url.buildUpon().path(file).build();
                        return bridge.getLocalServer().shouldInterceptRequest(new Routed(request, routed));
                    }
                }
            }
            return super.shouldInterceptRequest(view, request);
        }

        private static String stripSlash(String p) {
            return p.endsWith("/") ? p.substring(0, p.length() - 1) : p;
        }

        private boolean exists(String path) {
            try (InputStream in = bridge.getContext().getAssets().open("public" + path)) {
                return in != null;
            } catch (IOException e) {
                return false;
            }
        }
    }

    /** 换了网址的请求，别的照旧 */
    static class Routed implements WebResourceRequest {
        private final WebResourceRequest base;
        private final Uri url;

        Routed(WebResourceRequest base, Uri url) {
            this.base = base;
            this.url = url;
        }

        @Override public Uri getUrl() { return url; }
        @Override public boolean isForMainFrame() { return base.isForMainFrame(); }
        @Override public boolean isRedirect() { return base.isRedirect(); }
        @Override public boolean hasGesture() { return base.hasGesture(); }
        @Override public String getMethod() { return base.getMethod(); }
        @Override public Map<String, String> getRequestHeaders() { return base.getRequestHeaders(); }
    }
}
