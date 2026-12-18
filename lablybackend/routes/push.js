import express from "express";
import verifyActor from "../middlewares/verifyActor.js";
import { notifyEvent } from "../services/notifyEvents.js";
import PushSubscription from "../models/PushSubscription.js";
import { sendToUserDetailed, pushConfigured, pushHealth, endpointHost, getLastSend } from "../services/push.js";
import { httpErr, wrap } from "../services/access.js";

/**
 * routes/push.js   (mounted at /push)  Device alerts for calls and messages.
 *   GET  /push/public-key
 *   POST /push/subscribe     { subscription, clickUrl }
 *   POST /push/unsubscribe   { endpoint }
 *   POST /push/test          { delaySec? }   sends a test notification to YOUR devices (lock the phone first!)
 */
const router = express.Router();
router.use(verifyActor);

router.get("/public-key", wrap(async (req, res) => {
  if (!pushConfigured()) throw httpErr(503, "push_not_configured");
  res.json({ key: process.env.VAPID_PUBLIC_KEY });
}));

router.post("/subscribe", wrap(async (req, res) => {
  const sub = req.body?.subscription;
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) throw httpErr(400, "bad_subscription");
  const hadDevice = await PushSubscription.exists({ userId: req.user.id });
  await PushSubscription.findOneAndUpdate(
    { endpoint: sub.endpoint },
    {
      $set: {
        userId: req.user.id, // re-assigns the device if someone else logs in on it
        keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
        clickUrl: req.body?.clickUrl ? String(req.body.clickUrl).slice(0, 1500) : null,
        declarative: req.body?.declarative === true,
        userAgent: String(req.headers["user-agent"] || "").slice(0, 300),
      },
    },
    { upsert: true }
  );
  // Welcome: a NEW account (made in the last 7 days) turning alerts on for the first time. A push cannot be sent before the person allows alerts.
  const made = Date.parse(req.user.created_at || "");
  if (!hadDevice && Number.isFinite(made) && Date.now() - made < 7 * 24 * 3600 * 1000) notifyEvent(req.user.id, "welcome", {}).catch(() => {});
  res.json({ ok: true });
}));

router.post("/unsubscribe", wrap(async (req, res) => {
  if (req.body?.endpoint) await PushSubscription.deleteOne({ endpoint: req.body.endpoint, userId: req.user.id });
  res.json({ ok: true });
}));

// What the server knows: are the keys and the web-push package fine, which devices are registered for YOU, what happened last.
router.get("/status", wrap(async (req, res) => {
  const health = await pushHealth();
  const subs = await PushSubscription.find({ userId: req.user.id }).sort({ updatedAt: -1 }).lean();
  res.json({
    ...health,
    devices: subs.map((s) => ({ host: endpointHost(s.endpoint), since: s.createdAt, agent: (s.userAgent || "").slice(0, 80) })),
    lastSend: getLastSend(req.user.id),
  });
}));

router.post("/test", wrap(async (req, res) => {
  if (!pushConfigured()) throw httpErr(503, "push_not_configured");
  const count = await PushSubscription.countDocuments({ userId: req.user.id });
  if (!count) throw httpErr(409, "no_devices");
  const delay = Math.min(Math.max(Number(req.body?.delaySec) || 0, 0), 60);
  const run = () => sendToUserDetailed(req.user.id, { type: "test" }, { ttl: 120, urgency: "high", topic: "lably-test" });
  if (delay) {
    setTimeout(run, delay * 1000); // the result shows under "last send" in /push/status
    return res.json({ ok: true, devices: count, delaySec: delay });
  }
  const results = await run();
  res.json({ ok: results.some((r) => r.ok), devices: count, delaySec: 0, results });
}));

/**
 * POST /push/test-declarative { variant }   dev demo of WebKit's Declarative Web Push (iOS 18.4+ Home Screen apps) and badges.
 *   plain     : declarative notification, no service-worker code involved (the phone shows it by itself)
 *   badge     : declarative + app_badge 3 on the icon
 *   clear     : declarative, clears the badge (app_badge 0)
 *   sw-badge  : normal push whose service worker sets the badge to 3 with the Badging API
 *   sw-clear  : normal push, clears the badge
 * Format: https://webkit.org/blog/16535/meet-declarative-web-push/  ("web_push": 8030, "notification": {title, body, navigate, silent}, app_badge at top level)
 */
router.post("/test-declarative", wrap(async (req, res) => {
  if (!pushConfigured()) throw httpErr(503, "push_not_configured");
  const variant = String(req.body?.variant || "plain");
  if (!["plain", "badge", "clear", "sw-badge", "sw-clear"].includes(variant)) throw httpErr(400, "bad_variant");
  const count = await PushSubscription.countDocuments({ userId: req.user.id });
  if (!count) throw httpErr(409, "no_devices");
  const originOf = (s) => { try { return new URL(s.clickUrl).origin; } catch { return ""; } };
  const payloadFor = (s) => {
    if (variant === "sw-badge") return { type: "badge-test", badge: 3, url: s.clickUrl || "/" };
    if (variant === "sw-clear") return { type: "badge-test", badge: 0, url: s.clickUrl || "/" };
    const p = {
      web_push: 8030,
      notification: {
        title: variant === "clear" ? "LABLY badge cleared" : "LABLY declarative test",
        body: "Shown by iOS itself, no LABLY code ran.",
        navigate: `${originOf(s)}/call-test`, // must be a full address
        silent: false,
      },
    };
    if (variant === "badge") p.app_badge = 3;
    if (variant === "clear") p.app_badge = 0;
    return p;
  };
  const results = await sendToUserDetailed(req.user.id, { type: `declarative-${variant}` }, { ttl: 120, urgency: "high", payloadFor });
  res.json({ ok: results.some((r) => r.ok), variant, results });
}));

export default router;
