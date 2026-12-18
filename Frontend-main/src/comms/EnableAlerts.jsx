import { useEffect } from "react";
import { useComms } from "./commsContext";
import { currentSubscription, enablePush, pushStatus, savePush } from "./push";

/**
 * No visible button any more: asking for notifications is the job of LABLY's own "Stay in the loop" screen
 * (components/PushPermissionOverlay, shown by components/SetupGate) on every device.
 * This only keeps an already-allowed device in step with the server:
 *   - allowed + subscribed  -> tell the server who is signed in on this device
 *   - allowed, not subscribed (new sign-in / cleared data) -> subscribe quietly (no prompt is needed)
 */
export default function EnableAlerts() {
  const { call } = useComms();

  useEffect(() => {
    if (call) return undefined;
    let on = true;
    (async () => {
      if (pushStatus() !== "granted") return;
      const sub = await currentSubscription().catch(() => null);
      if (!on) return;
      if (sub) savePush(sub).catch(() => {});
      else enablePush().catch(() => {});
    })();
    return () => {
      on = false;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return null;
}
