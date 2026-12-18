import mongoose from "mongoose";

/**
 * One row per user + device: how many times that person answered "Don't Allow"
 * to the location prompt (counted on the device, see Frontend utils/getAccuratePosition.js).
 *   count     = the current count on that device (0 again once location works)
 *   maxCount  = the highest count ever seen on that device
 *   stuck     = count >= 2  (the phone has probably stopped asking)
 */
const LocationIssueSchema = new mongoose.Schema(
  {
    supabaseUserId: { type: String, required: true, index: true },
    deviceId: { type: String, required: true },
    count: { type: Number, default: 0, min: 0 },
    maxCount: { type: Number, default: 0, min: 0 },
    stuck: { type: Boolean, default: false, index: true },
    permissionState: { type: String, default: null }, // "granted" | "prompt" | "denied" | "unknown"
    standalone: { type: Boolean, default: false }, // installed app (PWA) vs browser tab
    platform: { type: String, enum: ["ios", "android", "desktop", "other"], default: "other" },
    userAgent: { type: String, default: null },
    lastDenialAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

LocationIssueSchema.index({ supabaseUserId: 1, deviceId: 1 }, { unique: true });

export default mongoose.model("LocationIssue", LocationIssueSchema);
