package household.skylight.board;

import android.util.AtomicFile;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.function.Predicate;
import javax.net.ssl.HttpsURLConnection;

final class FilesAndNetwork {
    static byte[] read(InputStream in, int limit) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int n;
        while ((n = in.read(buffer)) != -1) {
            if (bytes.size() + n > limit) throw new IOException("Size limit");
            bytes.write(buffer, 0, n);
        }
        return bytes.toByteArray();
    }
    static byte[] fetch(URL url, int limit, Predicate<URL> allowed) throws IOException {
        for (int redirect = 0; redirect < 5; redirect++) {
            if (!url.getProtocol().equals("https") || url.getUserInfo() != null ||
                (url.getPort() != -1 && url.getPort() != 443) || !allowed.test(url)) throw new IOException("Unexpected destination");
            HttpsURLConnection conn = (HttpsURLConnection)url.openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(20000);
            conn.setRequestProperty("User-Agent", "LakeviewBoard/1.0");
            conn.setRequestProperty("Accept", "*/*");
            try {
                int status = conn.getResponseCode();
                if (status >= 300 && status <= 399) {
                    String location = conn.getHeaderField("Location");
                    if (location == null) throw new IOException("No redirect destination");
                    url = new URL(url, location);
                    continue;
                }
                if (status != 200 || conn.getContentLengthLong() > limit) throw new IOException("Upstream unavailable");
                try (InputStream stream = conn.getInputStream()) { return read(stream, limit); }
            } finally { conn.disconnect(); }
        }
        throw new IOException("Too many redirects");
    }
    static boolean apple(URL url) {
        String host = url.getHost().toLowerCase(Locale.ROOT);
        return host.equals("icloud.com") || host.endsWith(".icloud.com");
    }
    static URL feed(String input) throws IOException {
        URL url = new URL(input.trim().replaceFirst("(?i)^webcal:", "https:"));
        if (!apple(url) || !"https".equals(url.getProtocol()) || url.getUserInfo() != null ||
            url.getRef() != null || (url.getPort() != -1 && url.getPort() != 443) || url.getPath().length() < 2)
            throw new IOException("Expected an iCloud subscription link");
        return url;
    }
    static void save(File file, byte[] bytes) throws IOException {
        AtomicFile atomic = new AtomicFile(file);
        FileOutputStream stream = atomic.startWrite();
        try { stream.write(bytes); atomic.finishWrite(stream); }
        catch (IOException | RuntimeException e) { atomic.failWrite(stream); throw e; }
    }
    static byte[] saved(File file, int limit) throws IOException {
        try (InputStream in = new AtomicFile(file).openRead()) { return read(in, limit); }
    }
    static String text(byte[] bytes) { return new String(bytes, StandardCharsets.UTF_8); }
    static byte[] bytes(String text) { return text.getBytes(StandardCharsets.UTF_8); }
}
