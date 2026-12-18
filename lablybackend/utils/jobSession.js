import jwt from "jsonwebtoken";

/**
 * utils/jobSession.js
 * A signed, 12-hour "job session" for a scientist who accepted from the EMAIL link (no app login).
 * It identifies the scientist; the comms code still checks they are the job's matched scientist.
 * Same signing secret as the email accept token (process.env.jwtkey). Prefix tells it apart from a Supabase token.
 */
export const JOB_SESSION_PREFIX = "lsj.";
export const isJobSession = (t) => typeof t === "string" && t.startsWith(JOB_SESSION_PREFIX);

export function signJobSession({ jobId, scientistId }) {
  return (
    JOB_SESSION_PREFIX +
    jwt.sign({ purpose: "job-session", jobId: String(jobId), scientistId: String(scientistId) }, process.env.jwtkey, { expiresIn: "12h" })
  );
}

export function verifyJobSession(token) {
  const d = jwt.verify(String(token).slice(JOB_SESSION_PREFIX.length), process.env.jwtkey);
  if (d.purpose !== "job-session") throw new Error("wrong token type");
  return d;
}
