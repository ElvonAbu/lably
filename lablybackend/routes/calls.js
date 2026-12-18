import express from "express";
import mongoose from "mongoose";
import Call, { ACTIVE_CALL } from "../models/Call.js";
import verifyActor from "../middlewares/verifyActor.js";
import { getParticipation, httpErr, wrap } from "../services/access.js";
import { publicCall, broadcastCall, transition, endAccepted } from "../services/callState.js";
import { PROVIDERS, providerList, defaultProvider } from "../services/providers/index.js";
import { emitToUser } from "../services/realtime.js";
import { notifyIncomingCall, startRingPushes, firstName } from "../services/pushHook.js";

/**
 * routes/calls.js   (mounted at /calls)   In-app audio calls, both directions, 4 providers.
 *   GET  /calls/providers            which providers have keys (+ the default)
 *   POST /calls/job/:jobId/start     { provider? }  caller starts; the callee follows the same provider
 *   POST /calls/:callId/accept       callee only   -> { call, join }
 *   POST /calls/:callId/decline | /cancel | /end
 *   POST /calls/:callId/token        participant; ACCEPTED only (reconnect / rejoin) -> { call, join }
 *   POST /calls/:callId/quality      { summary?, rating? }  each side posts its measured audio stats / 1-5 rating
 *   GET  /calls/:callId   GET /calls/active/me   GET /calls/job/:jobId/history
 * The backend owns the call state. Every transition is one atomic DB update.
 */
const router = express.Router();
router.use(verifyActor);

const RING_SECONDS = Number(process.env.CALL_RING_SECONDS || 40);

async function loadMine(callId, userId) {
  if (!mongoose.isValidObjectId(callId)) throw httpErr(400, "bad_call_id");
  const c = await Call.findById(callId);
  if (!c) throw httpErr(404, "not_found");
  if (c.callerUserId !== userId && c.calleeUserId !== userId) throw httpErr(403, "forbidden");
  return c;
}

async function mint(c, userId, name) {
  const P = PROVIDERS[c.provider || "livekit"];
  if (!P) throw httpErr(500, "unknown_provider");
  try {
    return await P.join(c, { userId, name, role: c.callerUserId === userId ? "caller" : "callee" });
  } catch (e) {
    console.error(`${P.id} join failed:`, e.message);
    throw httpErr(502, "provider_error", { detail: e.message });
  }
}

router.get("/providers", wrap(async (req, res) => {
  res.json({ providers: await providerList(), default: await defaultProvider() });
}));

router.post("/job/:jobId/start", wrap(async (req, res) => {
  const me = req.user.id;
  const p = await getParticipation(req.params.jobId, me);
  if (!p.active) throw httpErr(403, "calls_closed");
  if (!p.otherUserId) throw httpErr(409, "other_party_not_reachable");

  const providerId = String(req.body?.provider || (await defaultProvider()));
  const P = PROVIDERS[providerId];
  if (!P || !P.configured()) throw httpErr(400, "provider_not_configured", { provider: providerId });

  const busy = await Call.findOne({
    status: { $in: ACTIVE_CALL },
    $or: [{ callerUserId: { $in: [me, p.otherUserId] } }, { calleeUserId: { $in: [me, p.otherUserId] } }],
  });
  if (busy) {
    // double-tap on "call": hand back the same ringing call
    if (busy.status === "RINGING" && busy.callerUserId === me && String(busy.testRequestId) === String(p.job._id)) {
      return res.json({ call: publicCall(busy), otherName: p.otherName });
    }
    throw httpErr(409, "busy");
  }

  const _id = new mongoose.Types.ObjectId();
  const roomName = `call_${_id}`;
  let providerData;
  try {
    providerData = await P.prepare({ roomName });
  } catch (e) {
    console.error(`${P.id} prepare failed:`, e.message);
    throw httpErr(502, "provider_error", { detail: e.message });
  }

  const c = await Call.create({
    _id,
    testRequestId: p.job._id,
    callerUserId: me,
    calleeUserId: p.otherUserId,
    callerRole: p.role,
    calleeRole: p.otherRole,
    roomName,
    provider: providerId,
    providerData,
    ringExpiresAt: new Date(Date.now() + RING_SECONDS * 1000),
  });

  emitToUser(p.otherUserId, "call:incoming", { ...publicCall(c), fromName: p.myName });
  emitToUser(me, "call:update", publicCall(c)); // my other devices
  let push = { devices: 0, accepted: 0, detail: ["push error"] };
  try {
    push = await notifyIncomingCall(p.otherUserId, { callId: String(_id), jobId: String(p.job._id), fromName: firstName(p.myName), ttl: RING_SECONDS });
  } catch (e) {
    push.detail = [`push error: ${e.message}`];
  }
  startRingPushes(p.otherUserId, { callId: String(_id), jobId: String(p.job._id), fromName: firstName(p.myName), ringSeconds: RING_SECONDS });
  console.log(`call ${_id}: push to callee -> ${push.detail.join(" | ") || "no devices"}`);
  res.json({ call: publicCall(c), otherName: p.otherName, push });
}));

router.get("/active/me", wrap(async (req, res) => {
  const me = req.user.id;
  const c = await Call.findOne({
    $or: [
      { status: "RINGING", calleeUserId: me, ringExpiresAt: { $gt: new Date() } },
      { status: "ACCEPTED", $or: [{ callerUserId: me }, { calleeUserId: me }] },
    ],
  }).sort({ createdAt: -1 });
  if (!c) return res.json({ call: null });
  const p = await getParticipation(c.testRequestId, me);
  res.json({ call: publicCall(c), otherName: p.otherName, iAmCaller: c.callerUserId === me });
}));

router.get("/job/:jobId/history", wrap(async (req, res) => {
  await getParticipation(req.params.jobId, req.user.id);
  const rows = await Call.find({ testRequestId: req.params.jobId }).sort({ createdAt: -1 }).limit(30);
  res.json({ calls: rows.map((c) => ({ ...publicCall(c), quality: c.quality || {} })) });
}));

router.get("/:callId", wrap(async (req, res) => {
  const c = await loadMine(req.params.callId, req.user.id);
  res.json({ call: publicCall(c) });
}));

router.post("/:callId/accept", wrap(async (req, res) => {
  const me = req.user.id;
  const c = await Call.findOneAndUpdate(
    { _id: req.params.callId, calleeUserId: me, status: "RINGING", ringExpiresAt: { $gt: new Date() } },
    { $set: { status: "ACCEPTED", acceptedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!c) {
    const cur = mongoose.isValidObjectId(req.params.callId) ? await Call.findById(req.params.callId).lean() : null;
    throw httpErr(409, "call_not_active", { status: cur?.status || "NOT_FOUND" });
  }
  const p = await getParticipation(c.testRequestId, me);
  let join;
  try {
    join = await mint(c, me, p.myName);
  } catch (e) {
    await transition({ _id: c._id }, ["ACCEPTED"], { status: "FAILED", endedBy: "system", endReason: "provider_error" });
    broadcastCall(await Call.findById(c._id));
    throw e;
  }
  broadcastCall(c); // caller connects; callee's other devices dismiss
  res.json({ call: publicCall(c), join });
}));

router.post("/:callId/decline", wrap(async (req, res) => {
  const c = await transition(
    { _id: req.params.callId, calleeUserId: req.user.id }, ["RINGING"],
    { status: "DECLINED", endedBy: "callee", endReason: "declined" }
  );
  if (c) broadcastCall(c);
  res.json({ ok: true });
}));

router.post("/:callId/cancel", wrap(async (req, res) => {
  const c = await transition(
    { _id: req.params.callId, callerUserId: req.user.id }, ["RINGING"],
    { status: "CANCELLED", endedBy: "caller", endReason: "cancelled" }
  );
  if (c) broadcastCall(c);
  res.json({ ok: true });
}));

router.post("/:callId/end", wrap(async (req, res) => {
  const me = req.user.id;
  const c = await loadMine(req.params.callId, me);
  const side = c.callerUserId === me ? "caller" : "callee";
  if (c.status === "ACCEPTED") await endAccepted(c._id, side, "hangup");
  else if (c.status === "RINGING") {
    const u = await transition({ _id: c._id }, ["RINGING"], side === "caller"
      ? { status: "CANCELLED", endedBy: "caller", endReason: "cancelled" }
      : { status: "DECLINED", endedBy: "callee", endReason: "declined" });
    if (u) broadcastCall(u);
  }
  res.json({ ok: true }); // already finished = still fine (idempotent)
}));

router.post("/:callId/token", wrap(async (req, res) => {
  const me = req.user.id;
  const c = await loadMine(req.params.callId, me);
  if (c.status !== "ACCEPTED") throw httpErr(409, "call_not_active", { status: c.status });
  const p = await getParticipation(c.testRequestId, me);
  res.json({ call: publicCall(c), join: await mint(c, me, p.myName) });
}));

// Each side posts what it MEASURED (provider-independent browser stats) and/or a 1-5 rating.
router.post("/:callId/quality", wrap(async (req, res) => {
  const me = req.user.id;
  const c = await loadMine(req.params.callId, me);
  const side = c.callerUserId === me ? "caller" : "callee";
  const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : null);
  const set = {};
  const s = req.body?.summary;
  if (s && typeof s === "object") {
    set[`quality.${side}`] = {
      samples: num(s.samples), rttMs: num(s.rttMs), jitterMs: num(s.jitterMs), lossPct: num(s.lossPct),
      inKbps: num(s.inKbps), concealPct: num(s.concealPct), mos: num(s.mos),
      // why it may have sounded bad (see Frontend comms/pcTap.js diagnose + utils/audioMode.js)
      codec: typeof s.codec === "string" ? s.codec.slice(0, 20) : null,
      relay: typeof s.relay === "boolean" ? s.relay : null,
      networkType: typeof s.networkType === "string" ? s.networkType.slice(0, 20) : null,
      inLevel: num(s.inLevel), outLevel: num(s.outLevel),
      device: typeof s.device === "string" ? s.device.slice(0, 40) : null,
      region: typeof s.region === "string" ? s.region.slice(0, 30) : null,
      reconnects: num(s.reconnects), lkWorst: typeof s.lkWorst === "string" ? s.lkWorst.slice(0, 12) : null,
      firstAudibleMs: num(s.firstAudibleMs), jbMs: num(s.jbMs), outKbps: num(s.outKbps), discardedPct: num(s.discardedPct),
      connectMs: num(s.connectMs), joinMs: num(s.joinMs), theirJitterMs: num(s.theirJitterMs), theirLossPct: num(s.theirLossPct), inSilentPct: num(s.inSilentPct), outSilentPct: num(s.outSilentPct), micMuteEvents: num(s.micMuteEvents),
      mic: s.mic && typeof s.mic === "object"
        ? { sampleRate: num(s.mic.sampleRate), channelCount: num(s.mic.channelCount), echoCancellation: !!s.mic.echoCancellation, noiseSuppression: !!s.mic.noiseSuppression, autoGainControl: !!s.mic.autoGainControl }
        : null,
      audioMode: ["processed", "echo", "raw"].includes(s.audioMode) ? s.audioMode : null,
      standalone: s.standalone === true,
      verdict: typeof s.verdict === "string" ? s.verdict.slice(0, 300) : null,
      reasons: Array.isArray(s.reasons) ? s.reasons.slice(0, 8).map((x) => String(x).slice(0, 300)) : [],
    };
  }
  const rating = Number(req.body?.rating);
  if (rating >= 1 && rating <= 5) set[`quality.rating_${side}`] = Math.round(rating);
  if (Object.keys(set).length) await Call.updateOne({ _id: c._id }, { $set: set });
  res.json({ ok: true });
}));

export default router;
