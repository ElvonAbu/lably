/*
 * Web push helpers used by the setup screens (SetupGate / PushPermissionOverlay).
 *
 * The real work lives in comms/push.js (it asks for permission, subscribes the
 * device with the server's VAPID key and saves the subscription through
 * POST /push/subscribe). This file keeps the simple "granted | denied | default |
 * unsupported" answers the setup screens expect.
 */
import { enablePush as enableRealPush } from "../comms/push";

// iPhone Safari only exposes Notification to an installed app, so this is
// false there until LABLY is added to the Home Screen.
export const pushSupported = () =>
  typeof window !== "undefined" &&
  "Notification" in window &&
  "serviceWorker" in navigator &&
  "PushManager" in window;

export const pushPermission = () =>
  pushSupported() ? Notification.permission : "unsupported"; // "default" | "granted" | "denied"

/**
 * Asks the browser for permission and, if allowed, subscribes this device and
 * tells the server. Resolves with "granted" | "denied" | "default" | "unsupported".
 * Must be called from a tap (iPhone refuses the prompt otherwise).
 */
export async function enablePush() {
  if (!pushSupported()) return "unsupported";

  try {
    await enableRealPush();
    return "granted";
  } catch (error) {
    // comms/push.js throws "permission_denied" / "permission_default" when the person said no
    const refused = /^permission_(denied|default)$/.exec(error?.message || "");
    if (refused) return refused[1];

    // Permission itself is fine but the subscription or the server step failed:
    // let the person in, the device is re-subscribed on the next start (EnableAlerts).
    console.warn("LABLY: push subscription failed", error);
    return Notification.permission === "granted" ? "granted" : Notification.permission;
  }
}
