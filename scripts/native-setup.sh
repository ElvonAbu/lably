#!/usr/bin/env bash
# One-time setup of the native LABLY app (iPhone + Android). Run on your Mac from the project root:
#   bash scripts/native-setup.sh
# It is safe to run again. Read docs/NATIVE.md first (Apple + Firebase accounts are needed).
set -e
cd "$(dirname "$0")/../Frontend-main"
APP_ID=$(node -p "require('./capacitor.config.json').appId")

npm install
npm run build
[ -d ios ] || npx cap add ios
[ -d android ] || npx cap add android

# ---- iPhone: microphone text + background modes (Voice over IP) ----
PLIST=ios/App/App/Info.plist
pb() { /usr/libexec/PlistBuddy -c "$1" "$PLIST" 2>/dev/null || true; }
pb "Add :NSMicrophoneUsageDescription string LABLY uses the microphone for calls"
if ! /usr/libexec/PlistBuddy -c "Print :UIBackgroundModes" "$PLIST" >/dev/null 2>&1; then
  pb "Add :UIBackgroundModes array"
  pb "Add :UIBackgroundModes: string voip"
  pb "Add :UIBackgroundModes: string audio"
  pb "Add :UIBackgroundModes: string remote-notification"
fi

# ---- Android: permissions + register the phone account at start-up ----
MANIFEST=android/app/src/main/AndroidManifest.xml
for perm in RECORD_AUDIO MODIFY_AUDIO_SETTINGS POST_NOTIFICATIONS USE_FULL_SCREEN_INTENT MANAGE_OWN_CALLS FOREGROUND_SERVICE WAKE_LOCK VIBRATE; do
  grep -q "android.permission.$perm" "$MANIFEST" || perl -0pi -e "s#</manifest>#    <uses-permission android:name=\"android.permission.$perm\" />\n</manifest>#" "$MANIFEST"
done
JAVA_DIR="android/app/src/main/java/$(echo "$APP_ID" | tr . /)"
mkdir -p "$JAVA_DIR"
cat > "$JAVA_DIR/MainActivity.java" <<JAVA
package $APP_ID;

import android.os.Bundle;
import android.util.Log;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // lets Android show the real incoming-call screen. Reflection so it compiles whether the plugin is Kotlin object or static.
        try {
            Class<?> c = Class.forName("com.capacitor.voipcalls.VoipConnectionService");
            Object target = null;
            for (String f : new String[] {"Companion", "INSTANCE"}) {
                try { target = c.getField(f).get(null); break; } catch (Exception ignored) { }
            }
            Class<?> k = target != null ? target.getClass() : c;
            for (java.lang.reflect.Method m : k.getMethods()) {
                if (m.getName().equals("registerPhoneAccount")) { m.invoke(target, this); break; }
            }
        } catch (Throwable t) {
            Log.w("LABLY", "phone account not registered: " + t);
        }
    }
}
JAVA

npx cap sync

cat <<'DONE'

Done. Still by hand (details in docs/NATIVE.md):
  iPhone : npm run native:ios --prefix Frontend-main   -> in Xcode: Signing, add Push Notifications + Background Modes capabilities.
  Android: put google-services.json in Frontend-main/android/app/ , then npm run native:android --prefix Frontend-main
DONE
