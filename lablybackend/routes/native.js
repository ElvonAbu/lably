import express from "express";
import verifyActor from "../middlewares/verifyActor.js";
import NativeDevice from "../models/NativeDevice.js";
import { httpErr, wrap } from "../services/access.js";
import { nativeHealth } from "../services/nativePush.js";

/**
 * routes/native.js   (mounted at /native)  Tokens of the native app, used to ring the phone like a real call.
 *   POST /native/register    { platform: "ios"|"android", kind: "voip"|"fcm", token, apnsEnv? }
 *   POST /native/unregister  { token }
 *   GET  /native/health      which keys are set (no secrets)
 */
const router = express.Router();
router.use(verifyActor);

router.post("/register", wrap(async (req, res) => {
  const { platform, kind, token, apnsEnv } = req.body || {};
  if (!["ios", "android"].includes(platform) || !["voip", "fcm"].includes(kind)) throw httpErr(400, "bad_device");
  if (typeof token !== "string" || token.length < 20 || token.length > 4096) throw httpErr(400, "bad_token");
  await NativeDevice.findOneAndUpdate(
    { token },
    { $set: { userId: req.user.id, platform, kind, apnsEnv: platform === "ios" && kind === "voip" ? (apnsEnv === "production" ? "production" : "sandbox") : null } },
    { upsert: true }
  );
  res.json({ ok: true });
}));

router.post("/unregister", wrap(async (req, res) => {
  const token = req.body?.token;
  if (typeof token !== "string") throw httpErr(400, "bad_token");
  await NativeDevice.deleteOne({ token, userId: req.user.id });
  res.json({ ok: true });
}));

router.get("/health", wrap(async (req, res) => {
  res.json({ ...nativeHealth(), myDevices: await NativeDevice.countDocuments({ userId: req.user.id }) });
}));

export default router;
