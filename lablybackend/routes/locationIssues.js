import express from "express";
import verifySupabaseAuth from "../middlewares/verifySupabaseAuth.js";
import devGuard from "../middlewares/devGuard.js";
import LocationIssue from "../models/LocationIssue.js";

/**
 * routes/locationIssues.js   (mounted at /location-issues)
 *   POST /location-issues          { deviceId, count, permissionState?, standalone?, platform? }
 *        the app reports how many times this person tapped "Don't Allow" on this device
 *        (count 0 = location works again). Needs a normal login.
 *   GET  /location-issues/summary  how many users are stuck, by platform / installed app
 *        (behind the same MATCH_DEV_KEY lock as /match-dev when that key is set)
 */
const router = express.Router();

const PLATFORMS = new Set(["ios", "android", "desktop", "other"]);

router.post("/", verifySupabaseAuth, async (req, res) => {
  try {
    const deviceId = String(req.body?.deviceId || "").slice(0, 80);
    const count = Math.floor(Number(req.body?.count));

    if (!deviceId || !Number.isFinite(count) || count < 0 || count > 1000) {
      return res.status(400).json({ message: "deviceId and a count of 0 or more are required." });
    }

    const platform = PLATFORMS.has(req.body?.platform) ? req.body.platform : "other";
    const now = new Date();

    const set = {
      count,
      stuck: count >= 2,
      permissionState: req.body?.permissionState ? String(req.body.permissionState).slice(0, 20) : null,
      standalone: req.body?.standalone === true,
      platform,
      userAgent: String(req.headers["user-agent"] || "").slice(0, 300),
    };
    if (count > 0) set.lastDenialAt = now;
    if (count === 0) set.resolvedAt = now;

    const row = await LocationIssue.findOneAndUpdate(
      { supabaseUserId: req.user.id, deviceId },
      { $set: set, $max: { maxCount: count } },
      { upsert: true, returnDocument: "after" }
    );

    res.json({ ok: true, count: row.count, stuck: row.stuck });
  } catch (err) {
    res.status(500).json({ message: "Could not save the location report.", error: err.message });
  }
});

router.get("/summary", devGuard, async (req, res) => {
  try {
    const [totals, byPlatform, everStuck, stuckNow] = await Promise.all([
      LocationIssue.countDocuments({}),
      LocationIssue.aggregate([
        { $match: { count: { $gt: 0 } } },
        { $group: { _id: { platform: "$platform", standalone: "$standalone" }, devices: { $sum: 1 }, stuck: { $sum: { $cond: ["$stuck", 1, 0] } } } },
        { $sort: { devices: -1 } },
      ]),
      LocationIssue.distinct("supabaseUserId", { maxCount: { $gte: 2 } }),
      LocationIssue.distinct("supabaseUserId", { count: { $gte: 2 } }),
    ]);

    res.json({
      devicesReporting: totals,
      usersEverStuck: everStuck.length, // tapped "Don't Allow" twice or more at some point
      usersStuckNow: stuckNow.length, // still at 2 or more (location not working again yet)
      byPlatform: byPlatform.map((r) => ({ platform: r._id.platform, installedApp: r._id.standalone, devicesWithDenials: r.devices, devicesStuck: r.stuck })),
    });
  } catch (err) {
    res.status(500).json({ message: "Could not build the summary.", error: err.message });
  }
});

export default router;
