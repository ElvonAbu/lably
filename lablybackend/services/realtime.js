/**
 * services/realtime.js   (PHASE 1: authenticated sockets)
 * ------------------------------------------------------------
 * Socket.IO wiring. Two kinds of events:
 *
 *   job_update     -> PATIENT UI. Sent to rooms  user:<supabaseUserId>
 *                     and job:<jobId>. Drives "N scientists are viewing..."
 *                     / Matched / NoCoverage.
 *   booking_offer  -> SCIENTIST app (future). Sent to room scientist:<id>.
 *                     Either a new offer, or { withdrawn: true } when the offer
 *                     is no longer valid (accepted by someone else / expired /
 *                     canceled).
 *
 * SECURITY (Phase 1):
 *   - Every connection must present a valid Supabase access token
 *     (socket.handshake.auth.token). No token / bad token -> rejected with
 *     the error "unauthorized".
 *   - The SERVER decides which rooms a socket may be in:
 *       user:<id>        always, for the verified user
 *       scientist:<id>   only if that user is a ScientistOps record
 *       job:<jobId>      only on request, and only if the user is that job's
 *                        patient or its accepted (matched) scientist
 *   - Any userId / scientistId sent by the client in "join" is ignored.
 */
import mongoose from "mongoose";
import { resolveActor } from "./actor.js";
import TestRequest from "../models/TestRequest.js";
import ScientistOps from "../models/ScientistOps.js";
import { buildProgress } from "./bookingProgressCore.js";

let io = null;

export function initRealtime(socketIoInstance) {
  io = socketIoInstance;

  // 1) Authenticate before the connection is accepted.
  io.use(async (socket, next) => {
    try {
      // DEV ONLY: the /match-dev console has no Supabase login. Never active in production.
      if (socket.handshake.auth?.dev === true && process.env.NODE_ENV !== "production") {
        const devKey = process.env.MATCH_DEV_KEY;
        if (!devKey || socket.handshake.auth.devKey === devKey) {
          socket.data.dev = true;
          return next();
        }
      }

      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("unauthorized"));

      const actor = await resolveActor(token); // Supabase login OR scientist email-link session
      if (!actor) return next(new Error("unauthorized"));

      socket.data.userId = actor.userId;
      if (actor.scientistId) {
        socket.data.scientistId = actor.scientistId;
      } else {
        // Is this user also a scientist? (ScientistOps.supabaseUserId)
        const sci = await ScientistOps.findOne({ supabaseUserId: actor.userId }).select("_id").lean();
        socket.data.scientistId = sci ? String(sci._id) : null;
      }

      return next();
    } catch (err) {
      console.error("socket auth failed:", err.message);
      return next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    // 2) Personal rooms are decided by the server, never by the client.
    if (socket.data.userId) socket.join(`user:${socket.data.userId}`);
    if (socket.data.scientistId) {
      socket.join(`scientist:${socket.data.scientistId}`);
    }

    // 3) Job room: only the patient who owns it, or the matched scientist.
    socket.on("join", async (payload = {}, ack) => {
      const reply = typeof ack === "function" ? ack : () => {};
      try {
        if (socket.data.dev) {
          if (payload?.scientistId) socket.join(`scientist:${String(payload.scientistId)}`);
          if (payload?.jobId) socket.join(`job:${String(payload.jobId)}`);
          return reply({ ok: true });
        }
        const jobId = String(payload?.jobId || "");
        if (!mongoose.isValidObjectId(jobId)) {
          return reply({ ok: false, error: "bad_job_id" });
        }

        const job = await TestRequest.findById(jobId)
          .select("supabaseUserId scientistId")
          .lean();
        if (!job) return reply({ ok: false, error: "not_found" });

        const isPatient = job.supabaseUserId === socket.data.userId;
        const isScientist =
          !!job.scientistId &&
          !!socket.data.scientistId &&
          String(job.scientistId) === socket.data.scientistId;

        if (!isPatient && !isScientist) {
          return reply({ ok: false, error: "forbidden" });
        }

        socket.join(`job:${jobId}`);
        return reply({ ok: true });
      } catch (err) {
        console.error("socket join failed:", err.message);
        return reply({ ok: false, error: "server_error" });
      }
    });

    // Typing indicator: only forwarded inside a job room the socket already joined.
    socket.on("typing", (payload = {}) => {
      const jobId = String(payload?.jobId || "");
      if (jobId && socket.rooms.has(`job:${jobId}`)) {
        socket.to(`job:${jobId}`).emit("typing", { jobId, from: socket.data.userId });
      }
    });
  });

  console.log("LABLY socket.io ready (authenticated)");
}

/**
 * What the patient is allowed to see over the socket.
 * The scientist id list stays on the server; the UI only needs the count.
 */
function publicJob(job) {
  const ms = job.matchingState || {};
  return {
    ...job,
    progressView: buildProgress(job), // { done, sampleCode, paymentRequired } for the Booking Timeline
    matchingState: {
      stageIndex: ms.stageIndex,
      currentStageMin: ms.currentStageMin,
      notifiedCount: ms.notifiedCount,
      startedAt: ms.startedAt,
      expiresAt: ms.expiresAt,
    },
  };
}

/** Patient UI listens for this. Pass a plain object (job.toObject()). */
export function emitJobUpdate(job) {
  if (!io || !job) return;
  const payload = { type: "job_update", job: publicJob(job) };
  if (job.supabaseUserId) {
    io.to(`user:${job.supabaseUserId}`).emit("job_update", payload);
  }
  if (job._id) {
    io.to(`job:${String(job._id)}`).emit("job_update", payload);
  }
}

/** Scientist app (and later the email pipeline) listens for this. */
export function emitBookingOffer(scientistId, offer) {
  if (!io || !scientistId) return;
  io.to(`scientist:${String(scientistId)}`).emit("booking_offer", offer);
}

/** Send any event to every device of one user (chat + call events use this). */
export function emitToUser(userId, event, payload) {
  if (!io || !userId) return;
  io.to(`user:${userId}`).emit(event, payload);
}

/** Is this person connected right now (any device)? Used for the chat's "Online" label. */
export async function isUserOnline(userId) {
  if (!io || !userId) return false;
  try {
    return (await io.in(`user:${userId}`).fetchSockets()).length > 0;
  } catch {
    return false;
  }
}
