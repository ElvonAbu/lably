/**
 * Daily: REST only (no SDK needed on the server). Needs DAILY_API_KEY.
 *
 * TODO(REMINDER): Daily calls FAIL until you add a payment method to your Daily account.
 * When that is done: set DAILY_PAYMENT_ADDED=true in lablybackend/.env and restart the backend.
 * Until then Daily is switched off here so it never breaks a call. It is last in the priority order
 * (LiveKit first, Agora second, Daily third): see services/providers/index.js.
 */
const API = "https://api.daily.co/v1";

async function dailyFetch(path, opts = {}) {
  const r = await fetch(API + path, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.DAILY_API_KEY}`, ...(opts.headers || {}) },
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Daily ${r.status}: ${body.info || body.error || "request failed"}`);
  return body;
}
const inHours = (h) => Math.floor(Date.now() / 1000) + h * 3600;

export default {
  id: "daily",
  label: "Daily",
  configured: () => !!process.env.DAILY_API_KEY && process.env.DAILY_PAYMENT_ADDED === "true",
  note: () =>
    process.env.DAILY_API_KEY && process.env.DAILY_PAYMENT_ADDED === "true"
      ? null
      : "REMINDER: add a payment method in your Daily account, then set DAILY_PAYMENT_ADDED=true",
  async prepare(call) {
    const room = await dailyFetch("/rooms", {
      method: "POST",
      body: JSON.stringify({
        name: call.roomName,
        privacy: "private",
        properties: { exp: inHours(4), eject_at_room_exp: true, enable_chat: false, enable_screenshare: false, start_video_off: true },
      }),
    });
    return { roomUrl: room.url };
  },
  async join(call, { userId, name }) {
    const t = await dailyFetch("/meeting-tokens", {
      method: "POST",
      body: JSON.stringify({
        properties: { room_name: call.roomName, user_id: userId, user_name: name, is_owner: false, start_video_off: true, exp: inHours(4) },
      }),
    });
    return { provider: "daily", url: call.providerData.roomUrl, token: t.token };
  },
  async end(call) {
    try {
      await dailyFetch(`/rooms/${call.roomName}`, { method: "DELETE" });
    } catch {
      /* already gone */
    }
  },
};
