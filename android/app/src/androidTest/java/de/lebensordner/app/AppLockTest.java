package de.lebensordner.app;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.Intent;
import android.view.View;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.After;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;

/** Sperrt und entsperrt die echte App mit der PIN des Emulators. */
@RunWith(AndroidJUnit4.class)
public class AppLockTest {

    private Context context;

    @Before
    public void setUp() throws Exception {
        context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        Shell.run("pm grant " + context.getPackageName() + " android.permission.POST_NOTIFICATIONS");
        Shell.run("locksettings set-pin 1111");
        set(true, 0);
    }

    @After
    public void tearDown() throws Exception {
        set(false, 1);
        Shell.run("locksettings clear --old 1111");
    }

    private void set(boolean on, int minutes) {
        context.getSharedPreferences(AppLock.PREFS, Context.MODE_PRIVATE).edit().putBoolean(AppLock.ENABLED, on).putInt(AppLock.MINUTES, minutes).commit();
    }

    private static boolean locked(ActivityScenario<MainActivity> app) {
        AtomicBoolean out = new AtomicBoolean();
        app.onActivity(a -> {
            boolean locked = a.lock.locked();
            assertEquals("Inhalt verdeckt", locked ? View.INVISIBLE : View.VISIBLE, a.getBridge().getWebView().getVisibility());
            assertEquals("Sperrbild", locked ? View.VISIBLE : View.GONE, ((View) a.findViewById(R.id.lock_text).getParent()).getVisibility());
            out.set(locked);
        });
        return out.get();
    }

    private static boolean asking(ActivityScenario<MainActivity> app) {
        AtomicBoolean out = new AtomicBoolean();
        app.onActivity(a -> out.set(a.lock.asking()));
        return out.get();
    }

    private static void enterPin(ActivityScenario<MainActivity> app) throws Exception {
        assertTrue("entsperrt nach PIN", Shell.until(60, () -> {
            if (!locked(app)) return true;
            Shell.run("input text 1111");
            Shell.run("input keyevent 66");
            Thread.sleep(2500);
            return !locked(app);
        }));
    }

    @Test
    public void staysCoveredUntilPin() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            assertTrue("beim Start gesperrt", locked(app));
            Thread.sleep(3000);
            assertTrue("ohne PIN bleibt es gesperrt", locked(app));
            // Abgebrochen: nicht sofort neu fragen, erst beim Antippen des Knopfs
            assertTrue("Abfrage geschlossen", Shell.until(15, () -> { // das erste Zurück schließt nur die Tastatur
                if (!asking(app)) return true;
                Shell.run("input keyevent 4");
                Thread.sleep(1500);
                return !asking(app);
            }));
            Thread.sleep(1500);
            assertFalse("fragt nicht von selbst neu", asking(app));
            Shell.run("screencap -p /sdcard/sperre.png");
            assertTrue("nach Abbruch gesperrt", locked(app));
            app.onActivity(a -> a.findViewById(R.id.lock_button).performClick());
            assertTrue("fragt nach dem Antippen", asking(app));
            Thread.sleep(2500);
            enterPin(app);

            Shell.run("input keyevent 3");
            Thread.sleep(2000);
            context.startActivity(new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            assertTrue("nach dem Verlassen wieder gesperrt", Shell.until(15, () -> locked(app)));
            enterPin(app);

            set(true, 5);
            Shell.run("input keyevent 3");
            Thread.sleep(2000);
            context.startActivity(new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            Thread.sleep(3000);
            assertFalse("innerhalb der Frist offen", locked(app));
        }
    }

    @Test
    public void opensWithoutLock() {
        set(false, 1);
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            assertFalse(locked(app));
        }
    }
}
