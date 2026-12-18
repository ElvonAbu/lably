import mongoose from "mongoose";

/**
 * One row per token of the native LABLY app (Capacitor wrapper).
 *   kind "voip": iPhone PushKit token (wakes the phone and shows the real call screen)
 *   kind "fcm" : Firebase token (Android call alert; also iPhone regular push)
 * userId = Supabase user id, or "sci:<id>" for an email-link scientist, same as PushSubscription.
 */
const NativeDeviceSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    platform: { type: String, enum: ["ios", "android"], required: true },
    kind: { type: String, enum: ["voip", "fcm"], required: true },
    token: { type: String, required: true, unique: true },
    apnsEnv: { type: String, enum: ["sandbox", "production"], default: null }, // iOS only: Xcode runs = sandbox, TestFlight/App Store = production
  },
  { timestamps: true }
);

export default mongoose.model("NativeDevice", NativeDeviceSchema);
