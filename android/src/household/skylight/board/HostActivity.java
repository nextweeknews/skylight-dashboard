package household.skylight.board;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;

/** Starts the host in the background and draws nothing (Theme.NoDisplay), returning the screen to the kiosk browser. */
public final class HostActivity extends Activity {
    private static final String KIOSK = "de.ozerov.fully";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        startForegroundService(new Intent(this, HostService.class));
        Intent kiosk = getPackageManager().getLaunchIntentForPackage(KIOSK);
        if (kiosk != null) {
            try { startActivity(kiosk.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)); }
            catch (RuntimeException ignored) { /* Finishing still uncovers whatever was underneath. */ }
        }
        finish();
    }
}
