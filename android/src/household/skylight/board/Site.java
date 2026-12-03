package household.skylight.board;

import android.content.Context;
import java.io.*;
import java.net.URL;
import java.security.MessageDigest;
import java.util.*;
import java.util.zip.*;
import org.json.*;

final class Site {
    private static final int LIMIT = 8 * 1024 * 1024;
    private static final String RELEASES = "https://api.github.com/repos/nextweeknews/skylight-dashboard/releases/latest";
    final Map<String,byte[]> files = new HashMap<>();
    final String version;

    Site(byte[] zip) throws Exception {
        int total = 0;
        try (ZipInputStream stream = new ZipInputStream(new ByteArrayInputStream(zip))) {
            ZipEntry entry;
            while ((entry = stream.getNextEntry()) != null) {
                String name = entry.getName();
                if (entry.isDirectory()) continue;
                if (!name.matches("(index\\.html|version\\.json|parser\\.js|assets/[A-Za-z0-9._-]+)")) throw new IOException("Invalid asset path");
                byte[] file = FilesAndNetwork.read(stream, LIMIT - total);
                total += file.length;
                if (files.put(name, file) != null || files.size() > 200) throw new IOException("Invalid asset list");
            }
        }
        if (!files.containsKey("index.html") || !files.containsKey("parser.js") || !files.containsKey("version.json")) throw new IOException("Incomplete build");
        JSONObject info = new JSONObject(FilesAndNetwork.text(files.get("version.json")));
        if (info.getInt("hostApi") != 1) throw new IOException("Host update required");
        version = info.getString("version");
        String html = FilesAndNetwork.text(files.get("index.html"));
        java.util.regex.Matcher paths = java.util.regex.Pattern.compile("(?:src|href)=\"/(assets/[^\"]+)\"").matcher(html);
        boolean script = false;
        while (paths.find()) {
            String path = paths.group(1);
            if (!files.containsKey(path)) throw new IOException("Missing asset");
            script |= path.endsWith(".js");
        }
        if (!script) throw new IOException("Missing application");
    }

    static Site initial(Context ctx) throws Exception {
        try { return new Site(FilesAndNetwork.saved(new File(ctx.getFilesDir(), "web.zip"), LIMIT)); }
        catch (Exception ignored) {
            try (InputStream in = ctx.getAssets().open("board.zip")) { return new Site(FilesAndNetwork.read(in, LIMIT)); }
        }
    }

    Site update(Context ctx, Agenda agenda) throws Exception {
        byte[] metadata = FilesAndNetwork.fetch(new URL(RELEASES), 256000, u -> u.getHost().equals("api.github.com"));
        JSONObject release = new JSONObject(FilesAndNetwork.text(metadata));
        String tag = release.getString("tag_name");
        if (!tag.matches("board-[0-9a-f]{40}") || tag.substring(6).equals(version)) return this;
        JSONArray assets = release.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            if (!"board.zip".equals(asset.getString("name"))) continue;
            String expected = asset.getString("digest");
            String fixed = "https://github.com/nextweeknews/skylight-dashboard/releases/download/" + tag + "/board.zip";
            if (!fixed.equals(asset.getString("browser_download_url")) || !expected.matches("sha256:[a-f0-9]{64}")) throw new IOException("Invalid release");
            byte[] data = FilesAndNetwork.fetch(new URL(fixed), LIMIT, u -> u.getHost().equals("github.com") || u.getHost().endsWith(".githubusercontent.com"));
            StringBuilder digest = new StringBuilder("sha256:");
            for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) digest.append(String.format(Locale.ROOT, "%02x", b));
            if (!expected.contentEquals(digest)) throw new IOException("Invalid checksum");
            Site candidate = new Site(data);
            if (!candidate.version.equals(tag.substring(6))) throw new IOException("Version mismatch");
            agenda.checkParser(candidate);
            FilesAndNetwork.save(new File(ctx.getFilesDir(), "web.zip"), data);
            return candidate;
        }
        return this;
    }
}
