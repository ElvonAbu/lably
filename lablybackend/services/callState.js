import Call from "../models/Call.js";
import { emitToUser } from "./realtime.js";
import { PROVIDERS } from "./providers/index.js";
import { notifyCallEnded } from "./pushHook.js";

export function publicCall(c) {
  return {
    callId: String(c._id),
    jobId: String(c.testRequestId),
    status: c.status,
    provider: c.provider || "livekit",
    callerRole: c.callerRole,
    calleeRole: c.calleeRole,
    ringExpiresAt: c.ringExpiresAt,
    acceptedAt: c.acceptedAt || null,
    endedAt: c.endedAt || null,
    endedBy: c.endedBy || null,
    endReason: c.endReason || null,
    durationSec: c.durationSec ?? null,
  };
}

/** Tell both participants (all their devices) the new state. */
export function broadcastCall(c, event = "call:update", extra = {}) {
  const p = { ...publicCall(c), ...extra };
  // the callee's phone may still show a ringing alert: replace it with "Missed call"
  if (c.status === "CANCELLED" || c.status === "MISSED") notifyCallEnded(c.calleeUserId, { callId: String(c._id), jobId: c.testRequestId });
  emitToUser(c.callerUserId, event, p);
  emitToUser(c.calleeUserId, event, p);
}

/**
 * Atomically move a call out of `from` states. Returns the updated call, or
 * null if someone else already changed it (that is how races are decided).
 */
export async function transition(filter, from, set) {
  return Call.findOneAndUpdate(
    { ...filter, status: { $in: from } },
    { $set: { endedAt: new Date(), ...set } },
    { returnDocument: "after" }
  );
}

/** End an ACCEPTED call: store duration, close the LiveKit room, notify both. */
export async function endAccepted(callId, endedBy, reason = "hangup") {
  const c0 = await Call.findById(callId).select("acceptedAt").lean();
  const now = new Date();
  const dur = c0?.acceptedAt ? Math.max(0, Math.round((now - c0.acceptedAt) / 1000)) : 0;
  const c = await transition({ _id: callId }, ["ACCEPTED"], {
    status: "ENDED",
    endedBy,
    endReason: reason,
    durationSec: dur,
  });
  if (c) {
    Promise.resolve(PROVIDERS[c.provider || "livekit"]?.end(c)).catch(() => {}); // closes the room
    broadcastCall(c);
  }
  return c;
}
