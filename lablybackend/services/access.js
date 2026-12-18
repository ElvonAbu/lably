import mongoose from "mongoose";
import TestRequest from "../models/TestRequest.js";
import ScientistOps from "../models/ScientistOps.js";
import Users from "../models/signup.js";

export class HttpError extends Error {
  constructor(status, code, extra = {}) {
    super(code);
    this.status = status;
    this.extra = extra;
  }
}
export const httpErr = (status, code, extra) => new HttpError(status, code, extra);

/** Express 5 async wrapper: turns thrown HttpErrors into JSON responses. */
export const wrap = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ message: err.message, ...err.extra });
    }
    console.error("comms error:", err);
    return res.status(500).json({ message: "server_error" });
  }
};

/** Chat/calls are open only while the job is in one of these states. */
export const COMMS_OPEN = ["Matched", "Approved"];

/**
 * Who is this user in relation to this job? Throws 403 unless they are the
 * patient or the matched scientist. This is the ONE place that decides access.
 */
export async function getParticipation(jobId, userId) {
  if (!mongoose.isValidObjectId(jobId)) throw httpErr(400, "bad_job_id");
  const job = await TestRequest.findById(jobId)
    .select("supabaseUserId scientistId Status scientistSnapshot")
    .lean();
  if (!job) throw httpErr(404, "not_found");

  const sci = job.scientistId
    ? await ScientistOps.findById(job.scientistId).select("displayName supabaseUserId").lean()
    : null;

  const isPatient = job.supabaseUserId === userId;
  // a scientist is either linked to a Supabase login, or signed in through the email link ("sci:<id>")
  const isScientist = !!sci && ((!!sci.supabaseUserId && sci.supabaseUserId === userId) || userId === `sci:${sci._id}`);
  if (!isPatient && !isScientist) throw httpErr(403, "forbidden");

  const pat = await Users.findOne({ supabaseUserId: job.supabaseUserId }).select("firstname").lean();
  const patName = String(pat?.firstname || "").trim() || "Patient";
  const sciName = sci?.displayName || job.scientistSnapshot?.displayName || "Scientist";
  return {
    job,
    role: isPatient ? "patient" : "scientist",
    active: COMMS_OPEN.includes(job.Status),
    otherUserId: isPatient ? sci?.supabaseUserId || (sci ? `sci:${sci._id}` : null) : job.supabaseUserId,
    otherRole: isPatient ? "scientist" : "patient",
    myName: isPatient ? patName : sciName,
    otherName: isPatient ? sciName : patName,
  };
}
