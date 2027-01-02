package de.lebensordner.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    AppLock lock;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CalendarPlugin.class);
        registerPlugin(DriveAuthPlugin.class);
        registerPlugin(AppLockPlugin.class);
        registerPlugin(WidgetPlugin.class);
        super.onCreate(savedInstanceState);
        lock = new AppLock(this, getBridge() == null ? null : getBridge().getWebView());
    }

    @Override
    public void onStart() {
        super.onStart();
        lock.onStart();
    }

    @Override
    protected void onPostResume() {
        super.onPostResume();
        lock.onResume();
    }

    @Override
    public void onStop() {
        lock.onStop();
        super.onStop();
    }
}
