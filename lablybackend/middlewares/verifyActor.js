import verifySupabaseAuth from "./verifySupabaseAuth.js";
import { resolveActor } from "../services/actor.js";
import { isJobSession } from "../utils/jobSession.js";

/** Chat + call routes: accept a normal Supabase login OR a scientist's email-link job session. */
export default async function verifyActor(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (isJobSession(token)) {
    try {
      const a = await resolveActor(token);
      if (!a) return res.status(401).json({ message: "unauthorized" });
      req.user = { id: a.userId };
      return next();
    } catch {
      return res.status(401).json({ message: "link_expired" });
    }
  }
  return verifySupabaseAuth(req, res, next);
}
