package household.skylight.board;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.widget.TextView;

public final class HostActivity extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        startForegroundService(new Intent(this, HostService.class));
        TextView text = new TextView(this);
        text.setPadding(42, 42, 42, 42);
        text.setTextSize(21);
        text.setText("Lakeview Board Host\n\nThe dashboard runs on your paired home Wi-Fi.\nManage calendars from the Mac over USB.");
        setContentView(text);
    }
}
