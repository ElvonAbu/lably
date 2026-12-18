import supabaseAdmin from "../config/supabaseAdmin.js";
import ScientistOps from "../models/ScientistOps.js";
import { isJobSession, verifyJobSession } from "../utils/jobSession.js";

/**
 * Who is behind this token? Either a Supabase login, or the signed link from the accept email.
 * Returns { userId, scientistId? } or null. Used by the REST middleware AND the socket.
 * A scientist with no Supabase account is addressed as "sci:<ScientistOps id>"; if they do have one,
 * the link resolves to that same id so both ways of signing in are the same person.
 */
export async function resolveActor(token) {
  if (!token) return null;
  if (isJobSession(token)) {
    const d = verifyJobSession(token); // throws if bad/expired
    const sci = await ScientistOps.findById(d.scientistId).select("_id supabaseUserId").lean();
    if (!sci) return null;
    return { userId: sci.supabaseUserId || `sci:${sci._id}`, scientistId: String(sci._id), viaLink: true };
  }
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data?.user?.id) return null;
  return { userId: data.user.id, viaLink: false };
}
