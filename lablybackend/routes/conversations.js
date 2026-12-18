import express from "express";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import verifyActor from "../middlewares/verifyActor.js";
import { getParticipation, httpErr, wrap } from "../services/access.js";
import { emitToUser, isUserOnline } from "../services/realtime.js";
import { notifyNewMessage } from "../services/pushHook.js";
import ChatFile from "../models/ChatFile.js";
import TestRequest from "../models/TestRequest.js";
import { buildProgress } from "../services/bookingProgressCore.js";
import { chatFilePath } from "../utils/chatFileSig.js";

/**
 * routes/conversations.js   (mounted at /conversations)
 *   GET  /conversations/:jobId            -> conversation (created if the job is Matched) + unread + otherOnline
 *   GET  /conversations/:jobId/messages   ?before=ISO&limit=30
 *   POST /conversations/:jobId/messages   { text, clientId }
 *   POST /conversations/:jobId/attachments  ?name=&dur=&clientId=   body = the raw file (Content-Type = its type)
 *        photo (jpeg/png/webp/gif/heic), voice note (webm/ogg/mp4/mpeg/aac/wav/3gpp), PDF or Word file, max 8 MB.
 *        Needs the same login as text messages. The message comes back with attachment.url (a signed link, see
 *        routes/chatFiles.js): use  API_BASE + attachment.url  in <img> / <audio> / <a>.
 *   POST /conversations/:jobId/read
 * Live delivery: socket events message:new / message:read to user:<id> rooms.
 */
const router = express.Router();
router.use(verifyActor);

// tiny in-memory rate limit: 20 messages / 10 s / user
const hits = new Map();
function rateLimited(userId) {
  const now = Date.now();
  const arr = (hits.get(userId) || []).filter((t) => now - t < 10000);
  arr.push(now);
  hits.set(userId, arr);
  return arr.length > 20;
}

const pub = (m) => ({
  id: String(m._id),
  jobId: String(m.testRequestId),
  senderId: m.senderId,
  senderRole: m.senderRole,
  text: m.text || "",
  attachment: m.attachment?.fileId
    ? {
        kind: m.attachment.kind,
        name: m.attachment.name,
        mime: m.attachment.mime,
        size: m.attachment.size,
        durationSec: m.attachment.durationSec ?? null,
        url: chatFilePath(m.attachment.fileId),
      }
    : null,
  clientId: m.clientId || null,
  createdAt: m.createdAt,
  deliveredAt: m.deliveredAt || m.readAt || null,
  readAt: m.readAt || null,
});

async function getConvo(p) {
  let convo = await Conversation.findOne({ testRequestId: p.job._id });
  if (!convo && p.active) {
    convo = await Conversation.findOneAndUpdate(
      { testRequestId: p.job._id },
      { $setOnInsert: { patientUserId: p.job.supabaseUserId, scientistId: p.job.scientistId } },
      { upsert: true, new: true }
    );
  }
  return convo;
}

router.get("/:jobId", wrap(async (req, res) => {
  const p = await getParticipation(req.params.jobId, req.user.id);
  const convo = await getConvo(p);
  const unread = convo
    ? await Message.countDocuments({ conversationId: convo._id, senderId: { $ne: req.user.id }, readAt: null })
    : 0;
  const otherOnline = p.otherUserId ? await isUserOnline(p.otherUserId) : false;
  // the scientist also gets what the patient left for them: the note, the tests, where to go and the timeline state
  let job = null;
  if (p.role === "scientist") {
    const j = await TestRequest.findById(p.job._id).select("notes resolvedTests sampleId regNo location Status createdAt acceptedAt progress").lean();
    if (j) job = { notes: j.notes || "", tests: j.resolvedTests || [], sampleId: j.sampleId || null, regNo: j.regNo || null, location: j.location || null, status: j.Status, progress: buildProgress(j) };
  }
  res.json({ exists: !!convo, active: p.active, role: p.role, otherName: p.otherName, unread, otherOnline, job });
}));

router.get("/:jobId/messages", wrap(async (req, res) => {
  const p = await getParticipation(req.params.jobId, req.user.id);
  const convo = await Conversation.findOne({ testRequestId: p.job._id });
  if (!convo) return res.json({ messages: [] });
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 50);
  const q = { conversationId: convo._id };
  if (req.query.before) q.createdAt = { $lt: new Date(String(req.query.before)) };
  const rows = await Message.find(q).sort({ createdAt: -1 }).limit(limit).lean();
  res.json({ messages: rows.reverse().map(pub) });
}));

router.post("/:jobId/messages", wrap(async (req, res) => {
  const p = await getParticipation(req.params.jobId, req.user.id);
  if (!p.active) throw httpErr(403, "chat_closed");
  const text = String(req.body?.text ?? "").trim();
  if (!text || text.length > 2000) throw httpErr(400, "bad_text");
  if (rateLimited(req.user.id)) throw httpErr(429, "slow_down");

  const convo = await getConvo(p);
  const clientId = req.body?.clientId ? String(req.body.clientId).slice(0, 64) : null;
  if (clientId) {
    const dup = await Message.findOne({ conversationId: convo._id, clientId }).lean();
    if (dup) return res.json({ message: pub(dup) });
  }

  const online = p.otherUserId ? await isUserOnline(p.otherUserId) : false;
  const m = await Message.create({
    conversationId: convo._id,
    testRequestId: p.job._id,
    senderId: req.user.id,
    senderRole: p.role,
    text,
    clientId,
    deliveredAt: online ? new Date() : null, // grey double tick straight away when they are connected
  });
  await Conversation.updateOne({ _id: convo._id }, { $set: { lastMessageAt: m.createdAt } });

  const out = pub(m);
  emitToUser(req.user.id, "message:new", out); // my other devices
  if (p.otherUserId) {
    emitToUser(p.otherUserId, "message:new", out);
    notifyNewMessage(p.otherUserId, { jobId: out.jobId, fromName: p.myName, text });
  }
  res.json({ message: out });
}));

const MAX_FILE = 8 * 1024 * 1024;
const ALLOWED_MIME = /^(image\/(jpeg|png|webp|gif|heic|heif)|audio\/(webm|ogg|mp4|mpeg|aac|x-m4a|m4a|wav|x-wav|3gpp)|application\/pdf|application\/msword|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document)$/;
const LABEL = { image: "Sent a photo", audio: "Sent a voice message", file: "Sent a file" };

router.post("/:jobId/attachments", express.raw({ type: () => true, limit: MAX_FILE }), wrap(async (req, res) => {
  const p = await getParticipation(req.params.jobId, req.user.id);
  if (!p.active) throw httpErr(403, "chat_closed");
  if (rateLimited(req.user.id)) throw httpErr(429, "slow_down");

  const mime = String(req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
  if (!ALLOWED_MIME.test(mime)) throw httpErr(415, "file_type_not_allowed");
  const buf = req.body;
  if (!Buffer.isBuffer(buf) || buf.length === 0) throw httpErr(400, "empty_file");
  if (buf.length > MAX_FILE) throw httpErr(413, "file_too_large");

  const convo = await getConvo(p);
  const clientId = req.query.clientId ? String(req.query.clientId).slice(0, 64) : null;
  if (clientId) {
    const dup = await Message.findOne({ conversationId: convo._id, clientId }).lean();
    if (dup) return res.json({ message: pub(dup) });
  }

  const kind = mime.startsWith("image/") ? "image" : mime.startsWith("audio/") ? "audio" : "file";
  const name = String(req.query.name || "").replace(/[\u0000-\u001f\\/:*?"<>|]/g, "").trim().slice(0, 120) || (kind === "image" ? "photo" : kind === "audio" ? "voice-message" : "file");
  const dur = Number(req.query.dur);
  const durationSec = kind === "audio" && Number.isFinite(dur) && dur >= 0 ? Math.min(Math.round(dur), 3600) : undefined;

  const file = await ChatFile.create({ testRequestId: p.job._id, uploaderId: req.user.id, name, mime, size: buf.length, data: buf });
  const m = await Message.create({
    conversationId: convo._id,
    testRequestId: p.job._id,
    senderId: req.user.id,
    senderRole: p.role,
    text: "",
    attachment: { fileId: file._id, kind, name, mime, size: buf.length, durationSec },
    clientId,
    deliveredAt: (p.otherUserId ? await isUserOnline(p.otherUserId) : false) ? new Date() : null,
  });
  await Conversation.updateOne({ _id: convo._id }, { $set: { lastMessageAt: m.createdAt } });

  const out = pub(m);
  emitToUser(req.user.id, "message:new", out);
  if (p.otherUserId) {
    emitToUser(p.otherUserId, "message:new", out);
    notifyNewMessage(p.otherUserId, { jobId: out.jobId, fromName: p.myName, text: LABEL[kind] });
  }
  res.json({ message: out });
}));

// The app calls this when messages from the other person reached the phone (even if the chat is closed):
// their side shows the second grey tick.
router.post("/:jobId/delivered", wrap(async (req, res) => {
  const p = await getParticipation(req.params.jobId, req.user.id);
  const convo = await Conversation.findOne({ testRequestId: p.job._id });
  if (convo) {
    const now = new Date();
    const r = await Message.updateMany(
      { conversationId: convo._id, senderId: { $ne: req.user.id }, deliveredAt: null },
      { $set: { deliveredAt: now } }
    );
    if (r.modifiedCount && p.otherUserId) {
      emitToUser(p.otherUserId, "message:delivered", { jobId: String(p.job._id), at: now });
    }
  }
  res.json({ ok: true });
}));

router.post("/:jobId/read", wrap(async (req, res) => {
  const p = await getParticipation(req.params.jobId, req.user.id);
  const convo = await Conversation.findOne({ testRequestId: p.job._id });
  if (convo) {
    const now = new Date();
    // opening the chat also means it arrived: set "delivered" first, then "read" (two plain updates)
    await Message.updateMany(
      { conversationId: convo._id, senderId: { $ne: req.user.id }, deliveredAt: null },
      { $set: { deliveredAt: now } }
    );
    const r = await Message.updateMany(
      { conversationId: convo._id, senderId: { $ne: req.user.id }, readAt: null },
      { $set: { readAt: now } }
    );
    if (r.modifiedCount && p.otherUserId) {
      emitToUser(p.otherUserId, "message:read", { jobId: String(p.job._id), at: now });
    }
  }
  res.json({ ok: true });
}));

export default router;
