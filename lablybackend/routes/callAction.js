import crypto from "node:crypto";
import express from "express";
import mongoose from "mongoose";
import { transition, broadcastCall } from "../services/callState.js";
import { sendToUser } from "../services/push.js";
import { httpErr, wrap } from "../services/access.js";

/**
 * routes/callAction.js   (mounted at /call-action)   Buttons on the incoming-call NOTIFICATION (Android; iPhone shows no buttons).
 *   POST /call-action/decline   { callId, token }
 * A service worker has no login, so the push itself carries a short-lived signed token (valid for this one call and person).
 * Only DECLINE is done without the app open. Accepting needs the app (microphone, WebRTC), so Accept opens it.
 */
const secret = () => process.env.CALL_ACTION_SECRET || process.env.VAPID_PRIVATE_KEY || "dev-only-secret";
const sign = (s) => crypto.createHmac("sha256", secret()).update(s).digest("base64url");

export function makeActionToken(userId, callId, ttlSec = 120) {
  const body = `${userId}|${callId}|${Math.floor(Date.now() / 1000) + ttlSec}`;
  return `${Buffer.from(body).toString("base64url")}.${sign(body)}`;
}

function readActionToken(token, callId) {
  const [b, sig] = String(token || "").split(".");
  if (!b || !sig) return null;
  const body = Buffer.from(b, "base64url").toString();
  const ok = sig.length === sign(body).length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(body)));
  const [userId, cid, exp] = body.split("|");
  if (!ok || cid !== String(callId) || Number(exp) < Date.now() / 1000) return null;
  return userId;
}

const router = express.Router();

router.post("/decline", wrap(async (req, res) => {
  const { callId, token } = req.body || {};
  if (!mongoose.isValidObjectId(callId)) throw httpErr(400, "bad_call_id");
  const userId = readActionToken(token, callId);
  if (!userId) throw httpErr(401, "bad_token");
  const c = await transition(
    { _id: callId, calleeUserId: userId }, ["RINGING"],
    { status: "DECLINED", endedBy: "callee", endReason: "declined" }
  );
  if (c) {
    broadcastCall(c); // caller's open screen shows "Declined" at once
    sendToUser(c.callerUserId, { type: "call-declined", callId }, { ttl: 300, urgency: "high" }).catch(() => {}); // caller's phone if the app is closed
  }
  res.json({ ok: true });
}));

export default router;
