/* LABLY service worker: shows alerts when the app is closed and keeps the app-icon badge equal to the number of alerts still on screen.
   It does NOT cache anything. Alerts carry context (who, what) but never an address or test details. */
async function syncBadge() {
  try {
    const n = (await self.registration.getNotifications()).length;
    if (n > 0) await self.navigator.setAppBadge?.(n);
    else await self.navigator.clearAppBadge?.();
  } catch { /* badge not supported */ }
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

const COPY = {
  // welcome / matched / new request / message: the server writes title, body and tag (services/notifyEvents.js)
  event: (d) => ({ title: d.title || "LABLY", body: d.body || "", tag: d.tag, renotify: true, vibrate: [200, 100, 200] }),
  call: (d) => ({
    title: d.fromName ? `Incoming call from ${d.fromName}` : "Incoming LABLY call",
    body: "Open LABLY to answer.",
    tag: `call-${d.callId}`,
    requireInteraction: true, // stays on screen on Android
    vibrate: [400, 200, 400, 200, 400, 200, 400, 200, 400], // Android; iOS ignores vibration in web apps
    silent: false,
    renotify: true,
    // Buttons: Android Chrome shows them. iPhone web apps ignore them (Apple does not support notification buttons): there a tap opens the call screen.
    actions: [{ action: "decline", title: "Decline" }, { action: "accept", title: "Accept" }],
  }),
  "call-declined": (d) => ({
    title: "LABLY call declined",
    body: "They can't answer right now",
    tag: `call-${d.callId}`,
    renotify: true,
    vibrate: [200, 100, 200],
  }),
  "call-ended": (d) => ({
    title: d.fromName ? `Missed call from ${d.fromName}` : "Missed LABLY call",
    body: "You missed a call. Open LABLY to return the call.",
    tag: `call-${d.callId}`, // same tag: replaces the ringing alert at once
    renotify: true, // sounds / lights the screen again so the missed call is noticed
    vibrate: [200, 100, 200],
  }),
  message: (d) => ({
    title: "New LABLY message",
    body: "Open the app to read it",
    tag: `msg-${d.jobId}`,
    renotify: true,
  }),
  "badge-test": (d) => ({
    title: d.badge > 0 ? "LABLY badge test" : "LABLY badge cleared",
    body: d.badge > 0 ? "The LABLY icon should show a badge of 3 (set by the service worker)." : "The badge should be gone.",
    tag: "lably-badge-test",
  }),
  test: () => ({
    title: "LABLY test alert",
    body: "If you can read this with the app closed, alerts work.",
    tag: "lably-test",
  }),
};

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = {};
  }
  // Declarative Web Push (iOS 18.4+): the phone shows the notification itself. If this browser did not (no event.notification), show it from the payload.
  if (d.web_push === 8030 && d.notification) {
    if (event.notification) return; // handled declaratively: nothing to do here
    const n = d.notification;
    event.waitUntil(
      (async () => {
        await self.registration.showNotification(n.title || "LABLY", {
          body: `${n.body || ""} (shown by LABLY's service worker: this device did not use Declarative Web Push)`,
          icon: "/icon-192.png",
          badge: "/badge-96.png",
          data: { url: n.navigate || "/" },
        });
        if (typeof d.app_badge === "number") (d.app_badge > 0 ? self.navigator.setAppBadge?.(d.app_badge) : self.navigator.clearAppBadge?.());
      })()
    );
    return;
  }
  const o = (COPY[d.type] || COPY.test)(d);
  event.waitUntil(
    (async () => {
      // if the app is open in the background, nudge it to look for the call right now
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      open.forEach((w) => w.postMessage({ type: "sync" }));
      // app on screen: the app rings itself, so the alert stays silent (otherwise two sounds overlap)
      const visible = open.some((w) => w.visibilityState === "visible");
      // the app is on screen: show the alert INSIDE the app as well (a banner at the top), since the phone's own alert is taken down below
      if (visible && d.type === "event") open.forEach((w) => w.postMessage({ type: "alert", title: d.title, body: d.body, url: d.url }));
      await self.registration.showNotification(o.title, {
      body: o.body,
      tag: o.tag,
      requireInteraction: !!o.requireInteraction,
      vibrate: o.vibrate,
      renotify: !!o.renotify,
      silent: visible,
      actions: o.actions || [],
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      data: { url: d.url || "/", type: d.type, callId: d.callId, actionToken: d.actionToken },
      });
      // the person is looking at LABLY: the alert was only needed to satisfy the phone, so take it down again (no sound, no clutter)
      // (the "payment required" alert is kept: it is the one the person must not miss)
      if (visible && (d.type === "call" || (d.type === "event" && d.event !== "payment_required_patient"))) {
        await new Promise((r) => setTimeout(r, 1500));
        (await self.registration.getNotifications({ tag: o.tag })).forEach((n) => n.close());
      }
      if (d.type === "badge-test") (d.badge > 0 ? self.navigator.setAppBadge?.(d.badge) : self.navigator.clearAppBadge?.());
      else await syncBadge();
    })()
  );
});

// Tap: bring the open app to the front (it re-checks the server and shows the incoming call), else open it.
// A ring that is no longer valid is rejected by the server when you press Answer, so an old alert can never connect a dead call.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(syncBadge());
  const data = event.notification.data || {};
  let url = data.url || "/";
  // Decline: done right here, the app does not even open. The server tells the caller straight away.
  if (event.action === "decline") {
    event.waitUntil(
      fetch("/call-action/decline", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId: data.callId, token: data.actionToken }),
      }).catch(() => {})
    );
    return;
  }
  const accept = event.action === "accept";
  if (accept && !url.includes("#")) url += "#lably-accept"; // the app answers by itself once it has loaded
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of wins) {
        if ("focus" in w) {
          w.postMessage({ type: "sync", accept, url: url.split("#")[0] });
          await w.focus();
          return undefined;
        }
      }
      return self.clients.openWindow(url);
    })()
  );
});

self.addEventListener("notificationclose", (event) => event.waitUntil(syncBadge()));


/* ---- SPEED: the built app's files (hashed names, never change) are kept on the device -----------------------
 * After the first visit the app opens from the phone / laptop itself instead of downloading ~all of it again.
 * Only /assets/ (the production build) is cached: the dev server's files are never touched.
 */
const ASSET_CACHE = "lably-assets-v1";

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(names.filter((n) => n.startsWith("lably-assets-") && n !== ASSET_CACHE).map((n) => caches.delete(n)))
    )
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith("/assets/")) return;

  event.respondWith(
    caches.open(ASSET_CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) cache.put(req, res.clone());
      return res;
    })
  );
});
