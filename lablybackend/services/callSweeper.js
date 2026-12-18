import Call from "../models/Call.js";
import { broadcastCall, transition, endAccepted } from "./callState.js";
import { roomHasParticipants, livekitConfigured } from "./livekit.js";

const MAX_CALL_MIN = Number(process.env.CALL_MAX_MINUTES || 60);
let tick = 0;

/**
 * Restart-safe housekeeping (no per-call timers):
 *  - every 5s : RINGING past its deadline -> MISSED
 *  - every 30s: ACCEPTED calls whose LiveKit room stayed empty ~90s -> ENDED (abandoned),
 *               and calls longer than CALL_MAX_MINUTES -> ENDED (timeout)
 */
export function startCallSweeper() {
  setInterval(async () => {
    try {
      tick += 1;
      const now = new Date();

      const stale = await Call.find({ status: "RINGING", ringExpiresAt: { $lte: now } }).limit(50);
      for (const c of stale) {
        const u = await transition({ _id: c._id }, ["RINGING"], { status: "MISSED", endedBy: "system", endReason: "no_answer" });
        if (u) broadcastCall(u);
      }

      if (tick % 6 !== 0) return;
      const live = await Call.find({ status: "ACCEPTED" }).limit(100);
      for (const c of live) {
        if (now - c.acceptedAt > MAX_CALL_MIN * 60000) {
          await endAccepted(c._id, "system", "timeout");
          continue;
        }
        // abandoned-room detection needs the provider's server API: only wired for LiveKit
        if ((c.provider || "livekit") !== "livekit" || !livekitConfigured() || now - c.acceptedAt < 60000) continue;
        if (await roomHasParticipants(c.roomName)) {
          if (c.emptyChecks) await Call.updateOne({ _id: c._id }, { $set: { emptyChecks: 0 } });
        } else {
          const n = (c.emptyChecks || 0) + 1;
          if (n >= 3) await endAccepted(c._id, "system", "abandoned");
          else await Call.updateOne({ _id: c._id }, { $set: { emptyChecks: n } });
        }
      }
    } catch (err) {
      console.error("call sweeper:", err.message);
    }
  }, 5000);
  console.log("LABLY call sweeper running");
}
