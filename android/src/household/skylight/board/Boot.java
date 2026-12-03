package household.skylight.board;
import android.content.*;
public final class Boot extends BroadcastReceiver {
    @Override public void onReceive(Context ctx, Intent intent) {
        ctx.startForegroundService(new Intent(ctx, HostService.class));
    }
}
