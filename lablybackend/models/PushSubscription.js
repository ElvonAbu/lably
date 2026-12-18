import mongoose from "mongoose";

/** One row per browser/phone that agreed to alerts. userId = Supabase user id, or "sci:<id>" for an email-link scientist. */
const PushSubscriptionSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
    clickUrl: { type: String, default: null }, // where a tap should open (the scientist page includes its link token)
    declarative: { type: Boolean, default: false }, // this device understands Declarative Web Push (iOS 18.4+)
    userAgent: { type: String, default: null },
  },
  { timestamps: true }
);

export default mongoose.model("PushSubscription", PushSubscriptionSchema);
