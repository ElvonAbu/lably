import PushSubscription from "../models/PushSubscription.js";

/**
 * services/push.js: Web Push (works with the app closed on Android Chrome, and on iPhone once the app
 * is added to the Home Screen). Needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT in .env and: npm i web-push
 * Payloads are GENERIC: never put names, test names or medical information in a notification.
 */
let wp = null;
let wpError = null;

/** The push services want "mailto:you@example.com" (or an https address). A plain email gets the prefix added. */
function vapidSubject() {
  const raw = (process.env.VAPID_SUBJECT || "").trim();
  if (!raw) return "mailto:admin@example.com";
  if (/^(mailto:|https?:\/\/)/i.test(raw)) return raw;
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) return `mailto:${raw}`;
  return raw;
}

async function getWebPush() {
  if (wp) return wp;
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return null;
  try {
    const mod = await import("web-push");
    wp = mod.default || mod;
    wp.setVapidDetails(vapidSubject(), process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);
    wpError = null;
  } catch (e) {
    wp = null;
    const missing = e?.code === "ERR_MODULE_NOT_FOUND";
    wpError = missing ? "package web-push is not installed" : e?.message || String(e);
    console.error(`push: ${wpError}${missing ? ". Run: npm install   (in lablybackend)" : ". Check VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT in lablybackend/.env"}`);
  }
  return wp;
}

export const pushConfigured = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);

/** Which push service a device uses, from its address. */
export function endpointHost(endpoint) {
  try {
    const h = new URL(endpoint).host;
    if (h.includes("push.apple.com")) return "apple";
    if (h.includes("googleapis.com")) return "google";
    if (h.includes("mozilla")) return "mozilla";
    if (h.includes("windows.com")) return "microsoft";
    return h;
  } catch {
    return "unknown";
  }
}

// last send result per user, so the test page can show what really happened (in memory, dev aid)
const lastSend = new Map();
export const getLastSend = (userId) => lastSend.get(userId) || null;

/** Health of the push set-up, for the test page. */
export async function pushHealth() {
  const configured = pushConfigured();
  const lib = configured ? await getWebPush() : null;
  return {
    configured,
    packageInstalled: configured ? !!lib : null,
    problem: configured && !lib ? wpError : null,
    subjectIsPlaceholder: /example\.com|you@/.test(vapidSubject()),
  };
}

/**
 * Send to every device of one user. ttl = seconds the push service may keep it (a ring must not arrive late).
 * topic = a newer push with the same topic replaces an older undelivered one (ring -> missed call).
 * Returns one result per device: { host, ok } or { host, ok:false, status, error }. Never throws.
 */
const abs = (clickUrl, path) => {
  try { return path ? new URL(path, clickUrl).toString() : clickUrl || "/"; } catch { return clickUrl || "/"; }
};
/** What goes to one device. declarative = { title, body, path }: iOS 18.4+ devices get a Declarative Web Push (the phone shows it itself); every other device gets the normal payload that our service worker shows. */
function bodyFor(s, payload, declarative) {
  const url = abs(s.clickUrl, payload.path);
  if (declarative && s.declarative && process.env.DECLARATIVE_PUSH !== "off") {
    return { web_push: 8030, notification: { title: declarative.title, body: declarative.body, navigate: url, silent: false } };
  }
  return { ...payload, url };
}

export async function sendToUserDetailed(userId, payload, { ttl = 60, urgency = "normal", topic, payloadFor, declarative } = {}) {
  const results = [];
  try {
    const webpush = await getWebPush();
    if (!webpush) return [{ host: "-", ok: false, error: wpError || "push is not configured" }];
    if (!userId) return results;
    const subs = await PushSubscription.find({ userId }).lean();
    await Promise.all(
      subs.map(async (s) => {
        const host = endpointHost(s.endpoint);
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: s.keys },
            JSON.stringify(payloadFor ? payloadFor(s) : bodyFor(s, payload, declarative)), // payloadFor: exact JSON (Declarative Web Push demo)
            { TTL: ttl, urgency, ...(topic && host !== "apple" ? { topic: String(topic).slice(0, 32) } : {}) } // Apple answers BadWebPushTopic to our ids; the notification tag does the replacing there
          );
          results.push({ host, ok: true });
        } catch (e) {
          if (e?.statusCode === 404 || e?.statusCode === 410) {
            await PushSubscription.deleteOne({ _id: s._id }); // the device removed us: forget it
          }
          const error = String(e?.body || e?.message || "").slice(0, 200);
          console.error(`push to ${host} failed: ${e?.statusCode || ""} ${error}`);
          results.push({ host, ok: false, status: e?.statusCode || null, error });
        }
      })
    );
  } catch (e) {
    console.error("push error:", e.message);
    results.push({ host: "-", ok: false, error: e.message });
  }
  if (userId) lastSend.set(userId, { at: new Date().toISOString(), type: payload?.type, results });
  return results;
}

/** Same, but just returns how many devices accepted it. */
export async function sendToUser(userId, payload, opts) {
  const r = await sendToUserDetailed(userId, payload, opts);
  return r.filter((x) => x.ok).length;
}
