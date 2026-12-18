/**
 * services/turn.js: free TURN relay for in-app calls.
 *
 * Why: when a phone is behind a strict mobile-carrier NAT or a firewall that blocks UDP, a call
 * cannot connect directly. A TURN server relays the audio so the call still works. Audio at
 * ~20 kbps is tiny, so a free allowance covers a lot of calls.
 *
 * The browser NEVER holds permanent TURN secrets. The backend creates short-lived credentials and
 * sends them with the call's "join" data (see services/providers/livekit.js).
 *
 * Pick ONE option in lablybackend/.env (TURN_PROVIDER, or leave it empty to auto-detect from the keys):
 *
 *   cloudflare : TURN_CF_KEY_ID, TURN_CF_API_TOKEN        (Cloudflare Realtime TURN, free allowance)
 *   metered    : METERED_APP_NAME, METERED_API_KEY        (Metered / Open Relay, free monthly quota)
 *   coturn     : TURN_URLS, TURN_SECRET                   (your own coturn with use-auth-secret)
 *   static     : TURN_URLS, TURN_USERNAME, TURN_PASSWORD  (any TURN with fixed login, for quick tests)
 *   off        : do not send any TURN (LiveKit's own relay is used)
 *
 * Optional:
 *   TURN_CRED_TTL_SECONDS   life of the credentials (default 21600 = 6 h; a call can last this long)
 *   TURN_FETCH_TIMEOUT_MS   how long a join waits for the provider (default 3000)
 *   TURN_FORCE_RELAY=true   TEST ONLY: every call must use the relay. If calls still connect, TURN works.
 *
 * If anything fails, getIceServers() returns null and the call simply uses LiveKit's built-in relay.
 */
import crypto from "node:crypto";
import { probeAllocation } from "./turnProbe.js";

const TTL = () => Math.max(600, Number(process.env.TURN_CRED_TTL_SECONDS) || 6 * 3600);
const TIMEOUT = () => Math.max(500, Number(process.env.TURN_FETCH_TIMEOUT_MS) || 3000);

/** Which option is active (decided from .env only, no network). */
export function turnProviderId() {
  const e = process.env;
  const want = (e.TURN_PROVIDER || "").trim().toLowerCase();
  if (want === "off") return null;
  const ready = {
    cloudflare: !!(e.TURN_CF_KEY_ID && e.TURN_CF_API_TOKEN),
    metered: !!(e.METERED_APP_NAME && e.METERED_API_KEY),
    coturn: !!(e.TURN_URLS && e.TURN_SECRET),
    static: !!(e.TURN_URLS && e.TURN_USERNAME && e.TURN_PASSWORD),
  };
  if (want) return ready[want] ? want : null;
  return ["cloudflare", "metered", "coturn", "static"].find((id) => ready[id]) || null;
}

export const turnForceRelay = () => String(process.env.TURN_FORCE_RELAY || "").toLowerCase() === "true";

/** One line for the call test page. */
export function turnStatus() {
  const id = turnProviderId();
  if (!id) return "TURN: not set up (using the LiveKit relay only)";
  return `TURN: ${id}${turnForceRelay() ? " (RELAY FORCED: test mode)" : ""}`;
}

const withTimeout = async (url, opts = {}) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT());
  try {
    const r = await fetch(url, { ...opts, signal: ctl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
};

/** Make any provider's answer a clean RTCIceServer[]; drop port 53 (browsers warn about it and it is slow to fail). */
function normalize(raw) {
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const out = [];
  for (const s of list) {
    if (!s) continue;
    const urls = (Array.isArray(s.urls) ? s.urls : [s.urls || s.url]).filter(Boolean).filter((u) => !/:53(\?|$)/.test(u));
    if (!urls.length) continue;
    const one = { urls };
    if (s.username) one.username = s.username;
    if (s.credential) one.credential = s.credential;
    out.push(one);
  }
  return out;
}

const csv = (v) => String(v || "").split(",").map((x) => x.trim()).filter(Boolean);

const FETCHERS = {
  async cloudflare() {
    const { TURN_CF_KEY_ID: id, TURN_CF_API_TOKEN: token } = process.env;
    const j = await withTimeout(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: TTL() }),
    });
    return normalize(j.iceServers);
  },

  async metered() {
    const { METERED_APP_NAME: app, METERED_API_KEY: key } = process.env;
    const j = await withTimeout(`https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(key)}`);
    return normalize(j);
  },

  // coturn with `use-auth-secret` + `static-auth-secret=<TURN_SECRET>`: username = "<expiry>:<user>", password = HMAC-SHA1
  async coturn(userId) {
    const expiry = Math.floor(Date.now() / 1000) + TTL();
    const username = `${expiry}:${userId || "lably"}`;
    const credential = crypto.createHmac("sha1", process.env.TURN_SECRET).update(username).digest("base64");
    const urls = csv(process.env.TURN_URLS);
    const stun = urls.filter((u) => u.startsWith("stun:"));
    const turn = urls.filter((u) => !u.startsWith("stun:"));
    return normalize([...(stun.length ? [{ urls: stun }] : []), { urls: turn, username, credential }]);
  },

  async static() {
    const { TURN_USERNAME: username, TURN_PASSWORD: credential } = process.env;
    const urls = csv(process.env.TURN_URLS);
    const stun = urls.filter((u) => u.startsWith("stun:"));
    const turn = urls.filter((u) => !u.startsWith("stun:"));
    return normalize([...(stun.length ? [{ urls: stun }] : []), { urls: turn, username, credential }]);
  },
};

// Cloudflare / Metered credentials are not per-user, so one set is reused until half its life is gone
// (every set handed out is therefore valid for at least half of TURN_CRED_TTL_SECONDS).
let cache = null; // { id, at, servers }
let inflight = null;

/**
 * ICE servers for one participant, or null when TURN is off / unavailable (the call then falls back to LiveKit's relay).
 * Never throws.
 */
export async function getIceServers(userId) {
  const id = turnProviderId();
  if (!id) return null;
  try {
    if (id === "coturn") return (await FETCHERS.coturn(userId)) || null; // cheap: no network
    if (id === "static") return (await FETCHERS.static()) || null;
    const fresh = cache && cache.id === id && Date.now() - cache.at < (TTL() * 1000) / 2;
    if (fresh) return cache.servers;
    inflight = inflight || FETCHERS[id]().finally(() => (inflight = null));
    const servers = await inflight;
    if (!servers.some((s) => s.username)) throw new Error("no TURN entry in the answer");
    cache = { id, at: Date.now(), servers };
    return servers;
  } catch (e) {
    console.error(`TURN (${id}) unavailable, using LiveKit's relay instead:`, e.message);
    return cache && cache.id === id && Date.now() - cache.at < TTL() * 1000 ? cache.servers : null; // an older set may still be valid
  }
}

/**
 * Startup / `npm run check:turn` check: does the TURN server accept our login?  Never throws.
 * Resolves { state: "up" | "down" | "off", reason }.  It only does the login handshake (a few hundred bytes, no audio
 * through the relay), so it costs nothing from the provider's free allowance (see services/turnProbe.js).
 */
export async function checkTurn() {
  const id = turnProviderId();
  if (!id) return { state: "off", reason: "not set up (calls use the LiveKit relay only)" };
  const servers = await getIceServers("startup-check");
  if (!servers) return { state: "down", reason: "the provider did not give credentials (wrong keys, or no internet)" };
  const turn = servers.find((s) => s.username && s.urls.some((u) => /^turns?:/i.test(u)));
  if (!turn) return { state: "down", reason: "the provider gave no turn: address" };
  try {
    const r = await probeAllocation(turn);
    const extra = [r.note, r.failed.length ? `${r.failed.length} other route(s) did not answer: ${r.failed.join("; ")}` : ""].filter(Boolean).join("; ");
    return { state: "up", reason: `${id}: ${r.host}:${r.port} over ${r.via}, ${r.ms} ms${extra ? `; ${extra}` : ""}` };
  } catch (e) {
    return { state: "down", reason: `${id}: ${e.message}` };
  }
}
