import livekit from "./livekit.js";
import daily from "./daily.js";
import agora from "./agora.js";
import Call from "../../models/Call.js";

/**
 * Every provider implements:
 *   configured()            -> are its keys in .env (and is it allowed to run)?
 *   prepare(call)           -> create room/session (result stored on the call as providerData)
 *   join(call, {userId, name, role}) -> what THIS client needs to connect (sent by the API)
 *   end(call)               -> close the room (best effort)
 *   note()                  -> optional text shown on the test page (e.g. a reminder)
 * The provider is chosen per call by the caller; the other side follows automatically.
 */
export const PROVIDERS = { livekit, daily, agora };

/** Order of preference for calls that do not name a provider: LiveKit main, Agora next, Daily last. */
export const PRIORITY = ["livekit", "agora", "daily"];

/** Participant-minutes used this month, estimated from our own call log (a 1:1 call = 2 per minute). */
export async function monthUsage() {
  const start = new Date();
  start.setUTCDate(1);
  start.setUTCHours(0, 0, 0, 0);
  const rows = await Call.aggregate([
    { $match: { status: "ENDED", acceptedAt: { $gte: start } } },
    { $group: { _id: "$provider", sec: { $sum: "$durationSec" } } },
  ]);
  const out = {};
  rows.forEach((r) => {
    out[r._id || "livekit"] = Math.round(((r.sec || 0) * 2) / 60);
  });
  return out;
}

// Free allowance you want to stay inside, in participant-minutes per month: <ID>_BUDGET_MINUTES in .env
const budgetOf = (id) => {
  const v = Number(process.env[`${id.toUpperCase()}_BUDGET_MINUTES`]);
  return Number.isFinite(v) && v > 0 ? v : null;
};

export async function providerList() {
  const used = await monthUsage();
  return PRIORITY.map((id) => {
    const p = PROVIDERS[id];
    const usedMinutes = used[id] || 0;
    const budgetMinutes = budgetOf(id);
    return {
      id,
      label: p.label,
      configured: !!p.configured(),
      note: p.note?.() || null,
      usedMinutes,
      budgetMinutes,
      overBudget: !!budgetMinutes && usedMinutes >= budgetMinutes * 0.95,
    };
  });
}

/** CALL_PROVIDER if set and healthy, else the first provider in PRIORITY that is configured and not near its limit. */
export async function defaultProvider() {
  const ready = (await providerList()).filter((p) => p.configured);
  const want = process.env.CALL_PROVIDER;
  const pick = (want && ready.find((p) => p.id === want && !p.overBudget)) || ready.find((p) => !p.overBudget) || ready[0];
  return pick?.id || "livekit";
}
