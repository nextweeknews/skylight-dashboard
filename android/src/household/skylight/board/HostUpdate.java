package household.skylight.board;

import android.app.PendingIntent;
import android.content.*;
import android.content.pm.*;
import android.os.Build;
import java.io.*;
import java.net.URL;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;

/**
 * Updates this host app over the internet. Host builds are published as GitHub releases tagged `host-VERSIONCODE`
 * (by scripts/publish-host.sh, signed on the Mac). The newest one above the installed version is downloaded, checked
 * against GitHub's SHA-256 digest, then against its own contents (this package, that version code, this app's signing
 * certificate), and handed to Android's package installer. Android itself also refuses an update with another signer.
 *
 * The update needs no tap on the screen when Android allows it: this app must be its own installer of record and be
 * allowed to install packages, both set once by scripts/install-host.sh over USB. Otherwise Android shows its install
 * prompt on the display. A version that fails, or waits on that prompt, is retried after a few hours, not every check.
 */
final class HostUpdate {
    private static final String REPO = "https://github.com/nextweeknews/skylight-dashboard/releases/download/";
    private static final String RELEASES = "https://api.github.com/repos/nextweeknews/skylight-dashboard/releases?per_page=40";
    private static final String APK = "lakeview-board-host.apk";
    private static final int LIMIT = 32 * 1024 * 1024;
    private static final long RETRY = 6 * 3600_000L;

    private final Context ctx;
    HostUpdate(Context ctx) { this.ctx = ctx; }

    private SharedPreferences prefs() { return ctx.getSharedPreferences("host-update", Context.MODE_PRIVATE); }
    static void note(Context ctx, String status) { ctx.getSharedPreferences("host-update", Context.MODE_PRIVATE).edit().putString("status", status).commit(); }
    String status() { return prefs().getString("status", "Waiting for first check"); }

    /** Run at start-up: an install that was under way has finished if this process is running the new version. */
    void started() {
        try {
            long tried = prefs().getLong("tried", 0);
            if (status().startsWith("Installing") && tried > 0 && installed() >= tried) note(ctx, "Installed " + tried);
        } catch (Exception ignored) {}
    }

    long installed() throws Exception { return ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).getLongVersionCode(); }

    /** Looks for a newer host release and starts installing it. `force` skips the wait after a failed attempt. */
    void check(boolean force) throws Exception {
        long mine = installed();
        byte[] metadata = FilesAndNetwork.fetch(new URL(RELEASES), 1024 * 1024, u -> u.getHost().equals("api.github.com"));
        JSONArray releases = new JSONArray(FilesAndNetwork.text(metadata));
        JSONObject best = null;
        long bestCode = mine;
        for (int i = 0; i < releases.length(); i++) {
            JSONObject release = releases.getJSONObject(i);
            String tag = release.optString("tag_name");
            if (release.optBoolean("draft") || !tag.matches("host-[1-9][0-9]{0,8}")) continue;
            long code = Long.parseLong(tag.substring(5));
            if (code > bestCode) { best = release; bestCode = code; }
        }
        if (best == null) { note(ctx, "Up to date (" + mine + ")"); return; }

        SharedPreferences p = prefs();
        if (!force && p.getLong("tried", 0) == bestCode && System.currentTimeMillis() - p.getLong("at", 0) < RETRY) return;
        p.edit().putLong("tried", bestCode).putLong("at", System.currentTimeMillis()).apply();

        String tag = best.getString("tag_name");
        JSONArray assets = best.getJSONArray("assets");
        for (int i = 0; i < assets.length(); i++) {
            JSONObject asset = assets.getJSONObject(i);
            if (!APK.equals(asset.getString("name"))) continue;
            String expected = asset.optString("digest"), fixed = REPO + tag + "/" + APK;
            if (!fixed.equals(asset.getString("browser_download_url")) || !expected.matches("sha256:[a-f0-9]{64}")) throw new IOException("Invalid release");
            byte[] data = FilesAndNetwork.fetch(new URL(fixed), LIMIT, u -> u.getHost().equals("github.com") || u.getHost().endsWith(".githubusercontent.com"));
            StringBuilder digest = new StringBuilder("sha256:");
            for (byte b : MessageDigest.getInstance("SHA-256").digest(data)) digest.append(String.format(Locale.ROOT, "%02x", b));
            if (!expected.contentEquals(digest)) throw new IOException("Invalid checksum");
            File file = new File(ctx.getCacheDir(), APK);
            FilesAndNetwork.save(file, data);
            try {
                verify(file, bestCode);
                install(data, bestCode);
            } finally { file.delete(); }
            return;
        }
        throw new IOException("Release has no host APK");
    }

    /** The download must be this app, at the advertised version, signed with the same certificate as this install. */
    private void verify(File file, long code) throws Exception {
        PackageManager pm = ctx.getPackageManager();
        PackageInfo apk = pm.getPackageArchiveInfo(file.getPath(), PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES));
        PackageInfo mine = pm.getPackageInfo(ctx.getPackageName(), PackageManager.PackageInfoFlags.of(PackageManager.GET_SIGNING_CERTIFICATES));
        if (apk == null || !ctx.getPackageName().equals(apk.packageName) || apk.getLongVersionCode() != code) throw new IOException("Unexpected package");
        if (apk.signingInfo == null || apk.signingInfo.hasMultipleSigners() || mine.signingInfo.hasMultipleSigners()
            || !Arrays.equals(apk.signingInfo.getApkContentsSigners(), mine.signingInfo.getApkContentsSigners())) throw new IOException("Unexpected signer");
    }

    private void install(byte[] data, long code) throws Exception {
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        params.setSize(data.length);
        params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        params.setInstallReason(PackageManager.INSTALL_REASON_USER);
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (OutputStream out = session.openWrite(APK, 0, data.length)) {
                out.write(data);
                session.fsync(out);
            }
            Intent done = new Intent(ctx, InstallResult.class).putExtra("code", code);
            PendingIntent result = PendingIntent.getBroadcast(ctx, id, done, PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            note(ctx, "Installing " + code);
            // On success Android stops this process to replace the app; Boot restarts the host on MY_PACKAGE_REPLACED.
            session.commit(result.getIntentSender());
        } catch (Exception e) {
            installer.abandonSession(id);
            throw e;
        }
    }

    /** Hears how an install went. If Android wants the person at the display to confirm, it shows its prompt there. */
    public static final class InstallResult extends BroadcastReceiver {
        @Override public void onReceive(Context ctx, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            long code = intent.getLongExtra("code", 0);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                note(ctx, "Waiting for Install to be tapped on the display (" + code + ")");
                Intent confirm = Build.VERSION.SDK_INT >= 33 ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class) : null;
                if (confirm != null) {
                    try { ctx.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
                    catch (RuntimeException e) { note(ctx, "Needs install permission: run scripts/install-host.sh over USB (" + code + ")"); }
                }
            } else if (status == PackageInstaller.STATUS_SUCCESS) {
                note(ctx, "Installed " + code);
            } else {
                String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                note(ctx, "Install of " + code + " failed (" + status + (message == null ? "" : ": " + message) + ")");
            }
        }
    }
}
