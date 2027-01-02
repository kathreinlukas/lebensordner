package de.lebensordner.app;

import android.os.ParcelFileDescriptor;
import android.os.SystemClock;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.concurrent.Callable;

/** Befehle mit Rechten der Shell und Warten auf einen Zustand. */
final class Shell {

    static String run(String command) throws Exception {
        try (
            InputStream in = new ParcelFileDescriptor.AutoCloseInputStream(
                InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command)
            )
        ) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n; (n = in.read(buffer)) > 0;) out.write(buffer, 0, n);
            return out.toString("UTF-8");
        }
    }

    static boolean until(int seconds, Callable<Boolean> state) throws Exception {
        long end = SystemClock.elapsedRealtime() + seconds * 1000L;
        while (SystemClock.elapsedRealtime() < end) {
            if (state.call()) return true;
            SystemClock.sleep(250);
        }
        return state.call();
    }
}
