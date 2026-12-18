import crypto from "crypto";

/**
 * utils/chatFileSig.js: short-lived signed links for chat attachments.
 * <img> and <audio> tags cannot send an Authorization header, so every attachment URL
 * the API hands out carries ?exp=<unix seconds>&sig=<hmac>. Only people who are in the
 * chat ever receive such a URL (it is created inside the authenticated message routes).
 * Same secret as the other signed links (process.env.jwtkey).
 */
const secret = () => {
  const s = process.env.jwtkey;
  if (!s) throw new Error("jwtkey is not set");
  return s;
};

const mac = (fileId, exp) =>
  crypto.createHmac("sha256", secret()).update(`chatfile:${fileId}:${exp}`).digest("hex");

export function signChatFile(fileId, ttlSeconds = 6 * 3600, now = Date.now()) {
  const exp = Math.floor(now / 1000) + ttlSeconds;
  return { exp, sig: mac(String(fileId), exp) };
}

export function verifyChatFile(fileId, exp, sig, now = Date.now()) {
  const e = Number(exp);
  if (!Number.isFinite(e) || e * 1000 < now) return false;
  const want = Buffer.from(mac(String(fileId), e));
  const got = Buffer.from(String(sig || ""));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

/** Path the app prefixes with its API base, e.g. /chat-files/<id>?exp=..&sig=.. */
export function chatFilePath(fileId, ttlSeconds) {
  const { exp, sig } = signChatFile(fileId, ttlSeconds);
  return `/chat-files/${fileId}?exp=${exp}&sig=${sig}`;
}
