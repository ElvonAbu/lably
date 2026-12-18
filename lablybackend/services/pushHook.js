import { sendToUser, sendToUserDetailed } from "./push.js";
import Call from "../models/Call.js";
import { notifyEvent } from "./notifyEvents.js";
import { getParticipation } from "./access.js";
import { sendNativeCall } from "./nativePush.js";
import { makeActionToken } from "../routes/callAction.js";

/**
 * services/pushHook.js: called by the call/chat code. Generic wording only.
 * (Later, for a native app, FCM / PushKit + CallKit would be added here as well.)
 */
/** "Ada Obi" -> "Ada". The placeholders "Patient" / "Scientist" mean we do not know a name: the alert then says LABLY. */
export const firstName = (n) => {
  const f = String(n || "").trim().split(/\s+/)[0] || "";
  return /^(patient|scientist)$/i.test(f) ? "" : f.slice(0, 30);
};

// Where tapping the alert goes: a patient lands on the booking's call screen (the LABLY one, with Answer / Decline)
async function callPath(userId, jobId) {
  try {
    return (await getParticipation(jobId, userId)).role === "patient" ? `/location-search?job=${jobId}&open=call` : undefined;
  } catch {
    return undefined;
  }
}

export async function notifyIncomingCall(userId, { callId, jobId, fromName = "", ttl = 40 }) {
  // ttl = ring time, so a ring that could not be delivered in time is dropped instead of arriving late
  // Returns a short summary so the caller's debug log shows whether the push service accepted it.
  const r = await sendToUserDetailed(userId, { type: "call", callId, jobId, fromName, path: await callPath(userId, jobId), actionToken: makeActionToken(userId, callId, ttl + 20) }, { ttl, urgency: "high", topic: `c${callId}` });
  // native app (real call screen via CallKit / Android call UI); a failure here must never break the web alert
  const nat = await sendNativeCall(userId, { callId, jobId, fromName, ttl }).catch((e) => [`native error ${e.message}`]);
  return {
    devices: r.filter((x) => x.host !== "-").length + nat.length,
    accepted: r.filter((x) => x.ok).length + nat.filter((x) => /accepted/.test(x)).length,
    detail: [...r.map((x) => (x.ok ? `${x.host} accepted` : `${x.host} REFUSED ${x.status || ""} ${x.error || ""}`.trim())), ...nat],
  };
}

/** Caller hung up / nobody answered: replaces the ringing notification with "Missed call". */
export async function notifyCallEnded(userId, { callId, jobId }) {
  let fromName = "";
  try { fromName = firstName((await getParticipation(jobId, userId)).otherName); } catch { /* generic alert */ }
  await sendToUser(userId, { type: "call-ended", callId, fromName }, { ttl: 3600, urgency: "normal", topic: `c${callId}` });
}

export async function notifyNewMessage(userId, { jobId, fromName, text }) {
  await notifyEvent(userId, "message", { jobId, fromName, text });
}

/**
 * A phone that is locked only lights up / sounds when a notification ARRIVES, and web apps cannot ring like the Phone app.
 * Workaround: while the call is still ringing, send the alert again every few seconds (same tag, so it replaces itself).
 */
export function startRingPushes(userId, { callId, jobId, fromName = "", ringSeconds = 40 }) {
  // Seconds after the first alert. Spaced on purpose: Apple's push service can answer 429 (too many requests) or drop messages
  // when pushes arrive every few seconds. Override with CALL_REPEAT_SECONDS="8,18,30" (comma list) after testing on the real iPhone.
  const schedule = (process.env.CALL_REPEAT_SECONDS || "8,18,30")
    .split(",").map((x) => Number(x.trim())).filter((x) => x > 0 && x < ringSeconds);
  schedule.forEach((at, i) => {
    setTimeout(async () => {
      try {
        const c = await Call.findById(callId).select("status").lean();
        if (!c || c.status !== "RINGING") return; // answered / declined / cancelled / missed: stop
        await sendToUser(userId, { type: "call", callId, jobId, fromName, path: await callPath(userId, jobId), repeat: i + 1, actionToken: makeActionToken(userId, callId, ringSeconds + 20) },
          { ttl: Math.max(5, ringSeconds - at), urgency: "high", topic: `c${callId}` });
      } catch { /* best effort */ }
    }, at * 1000);
  });
}
