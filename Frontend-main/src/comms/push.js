import { apiClient } from "../api/apiClient";

/** Device alerts (Web Push). Works with the app closed on Android Chrome, and on iPhone once the app is added to the Home Screen. */
const urlB64 = (s) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
};

export const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = () => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

/** "unsupported" | "needs-install" (iPhone, not on the Home Screen yet) | "default" | "granted" | "denied" */
export function pushStatus() {
  if (isIos() && !isStandalone()) return "needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  return Notification.permission;
}

export async function currentSubscription() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg?.pushManager ? reg.pushManager.getSubscription() : null;
}

// Safari (a normal tab on iPhone) has no Notification API at all; only the Home Screen app does.
function needAlertsApi() {
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error(isIos() && !isStandalone() ? "This is Safari. Open LABLY from its Home Screen icon (use the Dev tools button there)." : "This browser cannot show alerts.");
  }
}

// Where a tap on an alert opens: the scientist's call page keeps its link token, patients go to the request screen.
const clickUrl = () =>
  window.location.pathname.startsWith("/scientist-job") ? window.location.href : `${window.location.origin}/home`;

/** Tell the server about this device (also re-run on load so a different login on the same phone takes it over). */
export async function savePush(sub) {
  await apiClient("/push/subscribe", { method: "POST", body: JSON.stringify({ subscription: sub.toJSON(), clickUrl: clickUrl(), declarative: "pushManager" in window }) });
}

/** MUST be called from a tap (iPhone refuses the permission prompt otherwise). */
export async function enablePush() {
  needAlertsApi();
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error(`permission_${perm}`);
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  const { key } = await apiClient("/push/public-key");
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64(key) });
  await savePush(sub);
  return sub;
}

export const sendTestPush = (delaySec = 0) => apiClient("/push/test", { method: "POST", body: JSON.stringify({ delaySec }) });
export const sendDeclarativeTest = (variant) => apiClient("/push/test-declarative", { method: "POST", body: JSON.stringify({ variant }) });
export const getPushStatus = () => apiClient("/push/status");

/** What THIS phone/browser can see (no server involved). */
export async function pushDiagnostics() {
  const out = {
    ios: isIos(), standalone: isStandalone(), status: pushStatus(),
    permission: "Notification" in window ? Notification.permission : "n/a",
    worker: "none", subscription: null,
  };
  if ("serviceWorker" in navigator) {
    const reg = await navigator.serviceWorker.getRegistration().catch(() => null);
    if (reg) {
      out.worker = reg.active ? "active" : reg.installing ? "installing" : reg.waiting ? "waiting" : "registered";
      const sub = reg.pushManager ? await reg.pushManager.getSubscription().catch(() => null) : null;
      if (sub) out.subscription = new URL(sub.endpoint).host;
    }
  }
  return out;
}

/** Shows a notification straight from the service worker (no server, no Apple/Google). Tells you if the phone itself can show alerts. */
export async function showLocalTest() {
  needAlertsApi();
  const reg = await navigator.serviceWorker.getRegistration();
  if (!reg) throw new Error("no service worker yet: tap Turn on alerts first");
  await reg.showNotification("LABLY local test", { body: "This one came from the phone itself, not the server.", tag: "lably-local", icon: "/icon-192.png" });
}
