package fun.tryliner.wrap;

import android.content.res.AssetManager;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URL;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;

final class LocalServer {

    static final int PORT = 41730;
    private static final String UPSTREAM = "https://api.tryliner.fun";
    private static final String YT_MUSIC = "https://music.youtube.com";
    private static final String YT_WWW = "https://www.youtube.com";
    private static final String BROWSER_AGENT =
            "Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) "
                    + "Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36";
    // soundcloud only serves the bundles that carry its web client id to a
    // desktop browser, so its relay talks as one
    private static final String DESKTOP_AGENT =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                    + "Chrome/130.0.0.0 Safari/537.36";

    private final AssetManager assets;
    private final ExecutorService pool = Executors.newFixedThreadPool(8);
    private ServerSocket server;

    LocalServer(AssetManager assets) {
        this.assets = assets;
    }

    void start() throws IOException {
        server = new ServerSocket();
        server.setReuseAddress(true);
        server.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"), PORT));
        Thread t = new Thread(() -> {
            while (!server.isClosed()) {
                try {
                    Socket socket = server.accept();
                    pool.execute(() -> handle(socket));
                } catch (IOException ignored) {
                }
            }
        }, "liner-http");
        t.setDaemon(true);
        t.start();
    }

    private void handle(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(60000);
            InputStream in = new BufferedInputStream(s.getInputStream());
            OutputStream out = new BufferedOutputStream(s.getOutputStream());

            String requestLine = readLine(in);
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 3) return;
            String method = parts[0];
            String target = parts[1];

            Map<String, String> headers = new LinkedHashMap<>();
            String header;
            while ((header = readLine(in)) != null && !header.isEmpty()) {
                int idx = header.indexOf(':');
                if (idx > 0) {
                    headers.put(header.substring(0, idx).trim().toLowerCase(Locale.ROOT), header.substring(idx + 1).trim());
                }
            }

            int length = 0;
            try {
                length = Integer.parseInt(headers.getOrDefault("content-length", "0"));
            } catch (NumberFormatException ignored) {
            }
            byte[] body = new byte[Math.max(length, 0)];
            int read = 0;
            while (read < length) {
                int n = in.read(body, read, length - read);
                if (n < 0) break;
                read += n;
            }
            body = Arrays.copyOf(body, read);

            if (target.startsWith("/__yt/")) {
                proxyYoutube(method, target, headers, body, out);
            } else if (target.startsWith("/__sc/")) {
                proxySoundCloud(method, target, headers, body, out);
            } else if (target.startsWith("/v1/") || target.startsWith("/v2/") || target.startsWith("/cdn-cgi/")) {
                proxy(method, target, headers, body, out);
            } else {
                serveFile(target, out);
            }
        } catch (Exception ignored) {
        }
    }

    private void proxyYoutube(String method, String target, Map<String, String> headers, byte[] body, OutputStream out) {
        HttpURLConnection connection = null;
        try {
            String rest = target.substring("/__yt/".length());
            int slash = rest.indexOf('/');
            String key = slash < 0 ? rest : rest.substring(0, slash);
            String path = slash < 0 ? "/" : rest.substring(slash);
            String base = "music".equals(key) ? YT_MUSIC : YT_WWW;
            URL url = new URL(base + path);
            connection = (HttpURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(45000);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("Host", url.getHost());
            // youtube answers 403 to InnerTube calls made from another origin; the relay
            // talks as a plain browser tab, without the local page's Origin/Referer
            String agent = headers.get("x-liner-user-agent");
            connection.setRequestProperty("User-Agent",
                    agent == null || agent.isEmpty() ? BROWSER_AGENT : agent);
            for (Map.Entry<String, String> e : headers.entrySet()) {
                String k = e.getKey();
                if (k.equals("host") || k.equals("connection") || k.equals("content-length")
                        || k.equals("accept-encoding") || k.equals("origin") || k.equals("referer")
                        || k.equals("cookie") || k.equals("user-agent") || k.equals("x-liner-user-agent")) continue;
                connection.setRequestProperty(k, e.getValue());
            }
            String cookie = cookieFor(base);
            if (!cookie.isEmpty()) connection.setRequestProperty("Cookie", cookie);
            if (body.length > 0) {
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                try (OutputStream os = connection.getOutputStream()) {
                    os.write(body);
                }
            }

            int status = connection.getResponseCode();
            Map<String, List<String>> responseHeaders = connection.getHeaderFields();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream != null) {
                byte[] chunk = new byte[16384];
                int n;
                while ((n = stream.read(chunk)) > 0) buffer.write(chunk, 0, n);
                stream.close();
            }
            byte[] payload = buffer.toByteArray();

            StringBuilder head = new StringBuilder();
            head.append("HTTP/1.1 ").append(status).append(' ').append(reason(status)).append("\r\n");
            for (Map.Entry<String, List<String>> e : responseHeaders.entrySet()) {
                String name = e.getKey();
                if (name == null) continue;
                String lower = name.toLowerCase(Locale.ROOT);
                if (lower.equals("transfer-encoding") || lower.equals("connection")
                        || lower.equals("content-length")
                        || lower.equals("set-cookie")) continue;
                for (String value : e.getValue()) {
                    head.append(name).append(": ").append(value).append("\r\n");
                }
            }
            // youtube cookies belong to the native side, never to the local origin
            List<String> cookies = responseHeaders.get("Set-Cookie");
            if (cookies != null) {
                for (String value : cookies) storeCookie(base, value);
            }
            head.append("Content-Length: ").append(payload.length).append("\r\n");
            head.append("Connection: close\r\n\r\n");
            out.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
            out.write(payload);
            out.flush();
        } catch (Exception e) {
            try {
                byte[] msg = ("{\"error\":{\"code\":502,\"message\":\"" + escape(e.getMessage()) + "\"}}")
                        .getBytes(StandardCharsets.UTF_8);
                String head = "HTTP/1.1 502 Bad Gateway\r\nContent-Type: application/json\r\nContent-Length: "
                        + msg.length + "\r\nConnection: close\r\n\r\n";
                out.write(head.getBytes(StandardCharsets.ISO_8859_1));
                out.write(msg);
                out.flush();
            } catch (IOException ignored) {
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static boolean isSoundCloudHost(String host) {
        if (host == null || host.isEmpty() || host.length() > 80) return false;
        for (int i = 0; i < host.length(); i++) {
            char c = host.charAt(i);
            if (c >= 'a' && c <= 'z') continue;
            if (c >= '0' && c <= '9') continue;
            if (c == '.' || c == '-') continue;
            return false;
        }
        return host.equals("soundcloud.com")
                || host.equals("www.soundcloud.com")
                || host.equals("api.soundcloud.com")
                || host.equals("api-v2.soundcloud.com")
                || host.endsWith(".sndcdn.com")
                || host.endsWith(".soundcloud.cloud");
    }

    private void proxySoundCloud(String method, String target, Map<String, String> headers, byte[] body, OutputStream out) {
        HttpURLConnection connection = null;
        try {
            String rest = target.substring("/__sc/".length());
            int slash = rest.indexOf('/');
            String host = (slash < 0 ? rest : rest.substring(0, slash)).toLowerCase(Locale.ROOT);
            String path = slash < 0 ? "/" : rest.substring(slash);
            if (!isSoundCloudHost(host)) {
                byte[] msg = "{\"error\":\"unknown soundcloud host\"}".getBytes(StandardCharsets.UTF_8);
                String head = "HTTP/1.1 404 Not Found\r\nContent-Type: application/json\r\nContent-Length: "
                        + msg.length + "\r\nConnection: close\r\n\r\n";
                out.write(head.getBytes(StandardCharsets.ISO_8859_1));
                out.write(msg);
                out.flush();
                return;
            }
            URL url = new URL("https://" + host + path);
            connection = (HttpURLConnection) url.openConnection();
            // soundcloud answers its api with redirects to signed media urls
            connection.setInstanceFollowRedirects(true);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(45000);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("User-Agent", DESKTOP_AGENT);
            for (Map.Entry<String, String> e : headers.entrySet()) {
                String k = e.getKey();
                if (k.equals("host") || k.equals("connection") || k.equals("content-length")
                        || k.equals("accept-encoding") || k.equals("origin") || k.equals("referer")
                        || k.equals("cookie") || k.equals("user-agent") || k.equals("x-liner-user-agent")) continue;
                connection.setRequestProperty(k, e.getValue());
            }
            if (body.length > 0) {
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                try (OutputStream os = connection.getOutputStream()) {
                    os.write(body);
                }
            }

            int status = connection.getResponseCode();
            Map<String, List<String>> responseHeaders = connection.getHeaderFields();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream != null) {
                byte[] chunk = new byte[16384];
                int n;
                while ((n = stream.read(chunk)) > 0) buffer.write(chunk, 0, n);
                stream.close();
            }
            byte[] payload = buffer.toByteArray();

            StringBuilder head = new StringBuilder();
            head.append("HTTP/1.1 ").append(status).append(' ').append(reason(status)).append("\r\n");
            for (Map.Entry<String, List<String>> e : responseHeaders.entrySet()) {
                String name = e.getKey();
                if (name == null) continue;
                String lower = name.toLowerCase(Locale.ROOT);
                if (lower.equals("transfer-encoding") || lower.equals("connection")
                        || lower.equals("content-length") || lower.equals("set-cookie")) continue;
                for (String value : e.getValue()) {
                    head.append(name).append(": ").append(value).append("\r\n");
                }
            }
            head.append("Content-Length: ").append(payload.length).append("\r\n");
            head.append("Connection: close\r\n\r\n");
            out.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
            out.write(payload);
            out.flush();
        } catch (Exception e) {
            try {
                byte[] msg = ("{\"error\":{\"code\":502,\"message\":\"" + escape(e.getMessage()) + "\"}}")
                        .getBytes(StandardCharsets.UTF_8);
                String head = "HTTP/1.1 502 Bad Gateway\r\nContent-Type: application/json\r\nContent-Length: "
                        + msg.length + "\r\nConnection: close\r\n\r\n";
                out.write(head.getBytes(StandardCharsets.ISO_8859_1));
                out.write(msg);
                out.flush();
            } catch (IOException ignored) {
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String cookieFor(String origin) {
        try {
            String cookie = android.webkit.CookieManager.getInstance().getCookie(origin + "/");
            return cookie == null ? "" : cookie;
        } catch (Exception e) {
            return "";
        }
    }

    private static void storeCookie(String origin, String value) {
        try {
            android.webkit.CookieManager.getInstance().setCookie(origin + "/", sanitizeCookie(value));
        } catch (Exception ignored) {
        }
    }

    private void proxy(String method, String target, Map<String, String> headers, byte[] body, OutputStream out) {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(UPSTREAM + target);
            connection = (HttpURLConnection) url.openConnection();
            if (connection instanceof HttpsURLConnection) {
                ((HttpsURLConnection) connection).setSSLSocketFactory((javax.net.ssl.SSLSocketFactory) javax.net.ssl.SSLSocketFactory.getDefault());
            }
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(45000);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Accept-Encoding", "identity");
            connection.setRequestProperty("Host", "api.tryliner.fun");
            for (Map.Entry<String, String> e : headers.entrySet()) {
                String k = e.getKey();
                if (k.equals("host") || k.equals("connection") || k.equals("content-length")
                        || k.equals("accept-encoding") || k.equals("origin") || k.equals("referer")
                        || k.equals("cookie")) continue;
                connection.setRequestProperty(k, e.getValue());
            }
            String edgeCookie = readEdgeCookie();
            if (!edgeCookie.isEmpty()) {
                connection.setRequestProperty("Cookie", edgeCookie);
            }
            if (body.length > 0) {
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(body.length);
                try (OutputStream os = connection.getOutputStream()) {
                    os.write(body);
                }
            }

            int status = connection.getResponseCode();
            Map<String, List<String>> responseHeaders = connection.getHeaderFields();
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            InputStream stream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            if (stream != null) {
                byte[] chunk = new byte[16384];
                int n;
                while ((n = stream.read(chunk)) > 0) buffer.write(chunk, 0, n);
                stream.close();
            }
            byte[] payload = buffer.toByteArray();

            StringBuilder head = new StringBuilder();
            head.append("HTTP/1.1 ").append(status).append(' ').append(reason(status)).append("\r\n");
            for (Map.Entry<String, List<String>> e : responseHeaders.entrySet()) {
                String name = e.getKey();
                if (name == null) continue;
                String lower = name.toLowerCase(Locale.ROOT);
                if (lower.equals("transfer-encoding") || lower.equals("connection") || lower.equals("content-length")) continue;
                for (String value : e.getValue()) {
                    if (lower.equals("set-cookie")) {
                        storeEdgeCookie(value);
                        value = sanitizeCookie(value);
                    }
                    head.append(name).append(": ").append(value).append("\r\n");
                }
            }
            head.append("Content-Length: ").append(payload.length).append("\r\n");
            head.append("Connection: close\r\n\r\n");
            out.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
            out.write(payload);
            out.flush();
        } catch (Exception e) {
            try {
                byte[] msg = ("{\"statusCode\":502,\"code\":\"PROXY_ERROR\",\"message\":\"" + escape(e.getMessage()) + "\"}").getBytes(StandardCharsets.UTF_8);
                String head = "HTTP/1.1 502 Bad Gateway\r\nContent-Type: application/json\r\nContent-Length: "
                        + msg.length + "\r\nConnection: close\r\n\r\n";
                out.write(head.getBytes(StandardCharsets.ISO_8859_1));
                out.write(msg);
                out.flush();
            } catch (IOException ignored) {
            }
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static String readEdgeCookie() {
        try {
            String cookie = android.webkit.CookieManager.getInstance().getCookie(UPSTREAM);
            return cookie == null ? "" : cookie;
        } catch (Exception e) {
            return "";
        }
    }

    private static void storeEdgeCookie(String value) {
        try {
            android.webkit.CookieManager.getInstance().setCookie(UPSTREAM, value);
        } catch (Exception ignored) {
        }
    }

    private static String sanitizeCookie(String value) {        String[] attrs = value.split(";");
        StringBuilder sb = new StringBuilder(attrs[0]);
        for (int i = 1; i < attrs.length; i++) {
            String a = attrs[i].trim();
            String lower = a.toLowerCase(Locale.ROOT);
            if (lower.startsWith("domain=") || lower.equals("secure") || lower.startsWith("samesite=none")) continue;
            sb.append("; ").append(a);
        }
        return sb.toString();
    }

    private void serveFile(String target, OutputStream out) throws IOException {
        String path = target;
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        try {
            path = URLDecoder.decode(path, "UTF-8");
        } catch (Exception ignored) {
        }
        if (path.equals("/") || path.isEmpty()) path = "/index.html";
        String asset = "www" + path;
        try {
            byte[] data = readAsset(asset);
            String mime = mime(path);
            String head = "HTTP/1.1 200 OK\r\nContent-Type: " + mime + "\r\nContent-Length: "
                    + data.length + "\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n";
            out.write(head.getBytes(StandardCharsets.ISO_8859_1));
            out.write(data);
            out.flush();
        } catch (IOException missing) {
            if (!path.contains(".")) {
                byte[] data = readAsset("www/index.html");
                String head = "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: "
                        + data.length + "\r\nConnection: close\r\n\r\n";
                out.write(head.getBytes(StandardCharsets.ISO_8859_1));
                out.write(data);
                out.flush();
                return;
            }
            byte[] msg = "Not found".getBytes(StandardCharsets.UTF_8);
            String head = "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain\r\nContent-Length: " + msg.length
                    + "\r\nConnection: close\r\n\r\n";
            out.write(head.getBytes(StandardCharsets.ISO_8859_1));
            out.write(msg);
            out.flush();
        }
    }

    private byte[] readAsset(String name) throws IOException {
        try (InputStream is = assets.open(name)) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            byte[] chunk = new byte[16384];
            int n;
            while ((n = is.read(chunk)) > 0) buffer.write(chunk, 0, n);
            return buffer.toByteArray();
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream line = new ByteArrayOutputStream();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') line.write(c);
        }
        if (c == -1 && line.size() == 0) return null;
        return line.toString("UTF-8");
    }

    private static String reason(int status) {
        switch (status) {
            case 200: return "OK";
            case 201: return "Created";
            case 204: return "No Content";
            case 301: return "Moved Permanently";
            case 302: return "Found";
            case 304: return "Not Modified";
            case 400: return "Bad Request";
            case 401: return "Unauthorized";
            case 403: return "Forbidden";
            case 404: return "Not Found";
            case 429: return "Too Many Requests";
            case 500: return "Internal Server Error";
            default: return "Status";
        }
    }

    private static String escape(String value) {
        if (value == null) return "";
        return value.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", " ");
    }

    private static String mime(String path) {
        String p = path.toLowerCase(Locale.ROOT);
        if (p.endsWith(".html")) return "text/html; charset=utf-8";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "text/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".gif")) return "image/gif";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".mp3")) return "audio/mpeg";
        return "application/octet-stream";
    }
}
