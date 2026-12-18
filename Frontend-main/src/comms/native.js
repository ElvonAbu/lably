import { Capacitor } from "@capacitor/core";
import * as api from "../api/commsApi";

/**
 * native.js: bridge to the REAL phone call screen (iPhone CallKit / Android call UI).
 * Only does anything inside the native LABLY app; in a browser every function is a harmless no-op.
 * The plugin is loaded lazily so the web build never touches native code.
 */
export const isNative = () => Capacitor.isNativePlatform();

let pluginPromise = null;
const plugin = () => {
  if (!pluginPromise) pluginPromise = import("@kapsula-chat/capacitor-push-calls").then((m) => m.CapacitorPushCalls);
  return pluginPromise;
};

const shown = new Set(); // call ids currently showing on the system call screen
const idOf = (e) => String(e?.callId ?? e?.id ?? e?.call?.callId ?? "");

export async function initNative({ log, onAnswered, onRejected }) {
  if (!isNative()) return () => {};
  const platform = Capacitor.getPlatform(); // "ios" | "android"
  const P = await plugin();
  const handles = [];
  const on = async (name, fn) => handles.push(await P.addListener(name, fn));
  try {
    await on("incomingCall", (e) => { shown.add(idOf(e)); log(`phone call screen shown (${idOf(e)})`); });
    await on("callAnswered", (e) => { log(`answered on the phone call screen (${idOf(e)})`); onAnswered(idOf(e)); });
    await on("callRejected", (e) => { shown.delete(idOf(e)); log(`declined on the phone call screen (${idOf(e)})`); onRejected(idOf(e)); });
    await on("callEnded", (e) => { shown.delete(idOf(e)); });
    await on("voipPushToken", (t) => {
      const token = t?.token || t?.value;
      if (token) api.registerNativeDevice("ios", "voip", token).then(() => log("iPhone call token saved")).catch((e) => log(`call token save failed: ${e?.message || e}`));
    });
    await on("registration", (t) => {
      if (t?.value) api.registerNativeDevice(platform, "fcm", t.value).then(() => log("push token saved")).catch(() => {});
    });
    await on("registrationError", (e) => log(`push registration error: ${e?.error || JSON.stringify(e)}`));

    if (platform === "ios") {
      await P.registerVoipNotifications(); // PushKit: lets Apple wake the app for a call
    } else {
      const perm = await P.checkPermissions();
      if (perm.receive !== "granted") await P.requestPermissions();
      await P.register(); // Firebase token for Android call alerts
    }
    log(`native call setup done (${platform})`);
  } catch (e) {
    log(`native call setup failed: ${e?.message || e}`);
  }
  return () => handles.forEach((h) => h?.remove?.());
}

/** Dismiss the system call screen for one call (answered elsewhere, cancelled, finished). */
export async function nativeEndCall(callId) {
  if (!isNative() || !callId) return;
  try {
    const P = await plugin();
    shown.delete(String(callId));
    await P.endCall({ callId: String(callId) });
  } catch { /* already gone */ }
}

/** The server says nothing is ringing any more: clear any call screen that is still up. */
export async function nativeEndAll() {
  if (!isNative() || !shown.size) return;
  for (const id of [...shown]) await nativeEndCall(id);
}
