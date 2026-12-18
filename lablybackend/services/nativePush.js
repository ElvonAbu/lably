import crypto from "node:crypto";
import fs from "node:fs";
import http2 from "node:http2";
import NativeDevice from "../models/NativeDevice.js";

/**
 * services/nativePush.js: rings the NATIVE app like a real phone call.
 *   iPhone : APNs "voip" push (PushKit) -> the app is woken and CallKit shows the system call screen.
 *   Android: Firebase (FCM) high-priority data message -> the plugin shows the system call UI.
 * Keys come from .env (see docs/NATIVE.md). Nothing here runs unless the keys are set.
 */
const env = () => process.env;
const readFileOrValue = (file, value) => {
  if (value) return value.replace(/\\n/g, "\n");
  if (file && fs.existsSync(file)) return fs.readFileSync(file, "utf8");
  return null;
};

export function nativeHealth() {
  const e = env();
  return {
    apns: !!(e.APNS_KEY_ID && e.APNS_TEAM_ID && e.APNS_BUNDLE_ID && readFileOrValue(e.APNS_KEY_FILE, e.APNS_KEY)),
    fcm: !!readFileOrValue(e.FIREBASE_SERVICE_ACCOUNT_FILE, e.FIREBASE_SERVICE_ACCOUNT_JSON),
    bundleId: e.APNS_BUNDLE_ID || null,
  };
}

// ---------- APNs (token based, no extra packages) ----------
let jwtCache = { token: null, at: 0 };
function apnsJwt() {
  const e = env();
  if (jwtCache.token && Date.now() - jwtCache.at < 40 * 60 * 1000) return jwtCache.token; // Apple wants a fresh one every <60 min
  const key = readFileOrValue(e.APNS_KEY_FILE, e.APNS_KEY);
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const head = b64({ alg: "ES256", kid: e.APNS_KEY_ID });
  const body = b64({ iss: e.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) });
  const sig = crypto.sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
  jwtCache = { token: `${head}.${body}.${sig}`, at: Date.now() };
  return jwtCache.token;
}

function apnsSend(host, token, payload, { ttlSec }) {
  const e = env();
  return new Promise((resolve) => {
    let done = false;
    const finish = (r) => { if (!done) { done = true; try { client.close(); } catch { /* closed */ } resolve(r); } };
    const client = http2.connect(`https://${host}`);
    client.on("error", (err) => finish({ ok: false, status: 0, error: err.message }));
    const req = client.request({
      ":method": "POST",
      ":path": `/3/device/${token}`,
      authorization: `bearer ${apnsJwt()}`,
      "apns-push-type": "voip",
      "apns-topic": `${e.APNS_BUNDLE_ID}.voip`,
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + ttlSec),
      "content-type": "application/json",
    });
    let status = 0;
    let data = "";
    req.on("response", (h) => { status = h[":status"]; });
    req.on("data", (c) => { data += c; });
    req.on("end", () => finish({ ok: status === 200, status, error: status === 200 ? null : data }));
    req.on("error", (err) => finish({ ok: false, status: 0, error: err.message }));
    req.setTimeout(8000, () => finish({ ok: false, status: 0, error: "timeout" }));
    req.end(JSON.stringify(payload));
  });
}

// ---------- FCM (firebase-admin, loaded only when needed) ----------
let fcmApp = null;
async function getMessaging() {
  if (!fcmApp) {
    const e = env();
    const json = readFileOrValue(e.FIREBASE_SERVICE_ACCOUNT_FILE, e.FIREBASE_SERVICE_ACCOUNT_JSON);
    if (!json) throw new Error("FIREBASE_SERVICE_ACCOUNT_FILE not set");
    const admin = (await import("firebase-admin")).default;
    fcmApp = admin.apps.length ? admin.app() : admin.initializeApp({ credential: admin.credential.cert(JSON.parse(json)) });
  }
  const admin = (await import("firebase-admin")).default;
  return admin.messaging(fcmApp);
}

/**
 * Rings every native device of this user. Returns short text lines for the log.
 * The wording is generic on purpose: names never travel through Apple/Google push servers.
 */
export async function sendNativeCall(userId, { callId, jobId, fromName = "", ttl = 40 }) {
  const devices = await NativeDevice.find({ userId }).lean();
  if (!devices.length) return [];
  const h = nativeHealth();
  const out = [];
  const common = { callId, jobId, handle: "LABLY", displayName: fromName ? `Call from ${fromName}` : "LABLY call", handleType: "generic", video: "false" };
  for (const d of devices) {
    try {
      if (d.kind === "voip") {
        if (!h.apns) { out.push("ios-voip skipped (APNS keys not set)"); continue; }
        // Xcode runs use Apple's sandbox, TestFlight/App Store use production. If the guess is wrong Apple says BadDeviceToken: try the other one.
        const hosts = d.apnsEnv === "production" ? ["api.push.apple.com", "api.sandbox.push.apple.com"] : ["api.sandbox.push.apple.com", "api.push.apple.com"];
        const payload = { aps: { "content-available": 1 }, type: "call", ...common };
        let r = await apnsSend(hosts[0], d.token, payload, { ttlSec: ttl });
        let used = hosts[0];
        if (!r.ok && /BadDeviceToken/.test(r.error || "")) {
          r = await apnsSend(hosts[1], d.token, payload, { ttlSec: ttl });
          used = hosts[1];
          if (r.ok) await NativeDevice.updateOne({ _id: d._id }, { $set: { apnsEnv: used.includes("sandbox") ? "sandbox" : "production" } });
        }
        out.push(r.ok ? `ios-voip accepted (${used.includes("sandbox") ? "sandbox" : "production"})` : `ios-voip REFUSED ${r.status} ${r.error}`);
        if (r.status === 410 || /Unregistered/.test(r.error || "")) await NativeDevice.deleteOne({ _id: d._id });
      } else if (d.platform === "android") {
        if (!h.fcm) { out.push("android skipped (Firebase key not set)"); continue; }
        const m = await getMessaging();
        await m.send({ token: d.token, data: { type: "call", ...common }, android: { priority: "high", ttl: ttl * 1000 } });
        out.push("android accepted");
      }
    } catch (err) {
      const msg = String(err?.message || err);
      out.push(`${d.platform}-${d.kind} REFUSED ${msg.slice(0, 120)}`);
      if (/registration-token-not-registered|invalid-registration-token/.test(msg)) await NativeDevice.deleteOne({ _id: d._id });
    }
  }
  return out;
}
