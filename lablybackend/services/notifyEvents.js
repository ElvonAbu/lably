import { sendToUser } from "./push.js";

/**
 * services/notifyEvents.js: every web push LABLY sends for a moment in the person's journey, in one place.
 * Each event says WHAT the person should read (LABLY, who, what happened) and WHERE a tap should open (path).
 *   declarative: true  -> iOS 18.4+ devices get a Declarative Web Push (the phone shows it, no LABLY code), every other device the normal push.
 *                         Only for events that need no badge / app logic. Turn all off with DECLARATIVE_PUSH=off.
 * Add a moment here, then call notifyEvent(userId, "name", ctx) where it happens.
 * Calls (ring, missed, declined) are in pushHook.js because they need buttons, repeats and tokens.
 */
const clip = (t, n) => { const x = String(t || "").replace(/\s+/g, " ").trim(); return x.length > n ? `${x.slice(0, n - 1)}…` : x; };

export const EVENTS = {
  // first time a person turns alerts on
  welcome: () => ({
    title: "Welcome to LABLY",
    body: "Alerts are on. We'll tell you when a scientist accepts your request, messages you or calls.",
    path: "/home", tag: "lably-welcome", declarative: true, ttl: 86400,
  }),
  // patient: a scientist accepted the booking
  // Payment wording unless PAYMENT_REQUIRED=false in .env (LABLY has no payment step yet, so by default we do not ask people to pay)
  matched_patient: ({ jobId }) => ({
    title: "Your scientist has been assigned!",
    body: process.env.PAYMENT_REQUIRED !== "false"
      ? "A scientist has been assigned to your request. Payment is required for their journey to begin."
      : "A scientist has been assigned to your request and will begin their journey to your location. Tap to message or call them.",
    path: `/location-search?job=${jobId}&open=timeline`, tag: `lably-match-${jobId}`, ttl: 3600, urgency: "high",
  }),
  // scientist: at the same moment the patient is told
  matched_scientist: ({ jobId }) => ({
    title: "New patient assignment",
    body: process.env.PAYMENT_REQUIRED !== "false"
      ? "You've been assigned to a patient. Once payment is confirmed, you'll be notified to begin your journey."
      : "You've been assigned to a patient. Open LABLY for the details.",
    path: "/scientist-job", tag: `lably-assigned-${jobId}`, ttl: 3600, urgency: "high",
  }),
  // scientist: a request near them is waiting (no address in the push)
  job_offer: ({ jobId }) => ({
    title: "New LABLY request near you",
    body: "A patient needs a lab test collected. Open LABLY to accept before someone else does.",
    path: "/scientist-job", tag: `lably-offer-${jobId}`, ttl: 120, urgency: "high",
  }),
  // patient: the scientist issued the sample code (the code itself is not shown on the lock screen)
  sample_code_patient: ({ jobId }) => ({
    title: "Your sample code is ready",
    body: "Open LABLY to see the code for your sample.",
    path: `/location-search?job=${jobId}&open=timeline`, tag: `lably-code-${jobId}`, ttl: 3600, urgency: "normal",
  }),
  // patient: the sample reached the hub
  hub_delivered_patient: ({ jobId }) => ({
    title: "Your sample reached the hub",
    body: "Thank you! Your sample is with the lab hub. We'll let you know when your results are ready.",
    path: `/location-search?job=${jobId}&open=timeline`, tag: `lably-hub-${jobId}`, ttl: 86400, urgency: "normal",
  }),
  // either side: a chat message. Title = who it is from, body = the message
  // patient: sent right after "assigned" (unless PAYMENT_REQUIRED=false)
  payment_required_patient: ({ jobId }) => ({
    title: "Payment required",
    body: "Payment is required for your scientist's journey to begin. Open LABLY to pay.",
    path: `/location-search?job=${jobId}&open=checkout`, tag: `lably-pay-${jobId}`, ttl: 3600, urgency: "high",
  }),
  // patient: payment confirmed
  payment_received_patient: ({ jobId }) => ({
    title: "Payment received",
    body: "Thank you! Your scientist is on the way to you.",
    path: `/location-search?job=${jobId}&open=timeline`, tag: `lably-paid-${jobId}`, ttl: 3600, urgency: "high",
  }),
  message: ({ fromName, text, jobId }) => ({
    title: clip(fromName, 40) || "LABLY",
    body: clip(text, 120) || "Sent you a message",
    path: `/location-search?job=${jobId}&open=chat`, tag: `lably-msg-${jobId}-${Date.now()}`, ttl: 3600, urgency: "normal", // unique tag: every message is its own alert, never merged into the last one
  }),
};

export async function notifyEvent(userId, event, ctx = {}) {
  if (!userId || !EVENTS[event]) return [];
  const e = EVENTS[event](ctx);
  return sendToUser(
    userId,
    { type: "event", event, title: e.title, body: e.body, tag: e.tag, path: e.path },
    { ttl: e.ttl || 600, urgency: e.urgency || "normal", declarative: e.declarative ? { title: e.title, body: e.body } : undefined }
  );
}
