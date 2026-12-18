import mongoose from "mongoose";

/** A chat attachment (photo, voice note, PDF). Stored in MongoDB, max 8 MB (see routes/conversations.js). */
const ChatFileSchema = new mongoose.Schema(
  {
    testRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "TestRequest", required: true, index: true },
    uploaderId: { type: String, required: true },
    name: { type: String, default: "file", maxlength: 120 },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// Same optional retention as messages: MESSAGE_RETENTION_DAYS=90 removes old files too.
const days = Number(process.env.MESSAGE_RETENTION_DAYS || 0);
if (days > 0) ChatFileSchema.index({ createdAt: 1 }, { expireAfterSeconds: days * 86400 });

export default mongoose.model("ChatFile", ChatFileSchema);
