import mongoose from "mongoose";

const MessageSchema = new mongoose.Schema(
  {
    conversationId: { type: mongoose.Schema.Types.ObjectId, ref: "Conversation", required: true },
    testRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "TestRequest", required: true },
    senderId: { type: String, required: true }, // Supabase user id
    senderRole: { type: String, enum: ["patient", "scientist"], required: true },
    // a message is text, an attachment, or both
    text: { type: String, default: "", maxlength: 2000, required: function () { return !this.attachment?.fileId; } },
    attachment: {
      fileId: { type: mongoose.Schema.Types.ObjectId, ref: "ChatFile" },
      kind: { type: String, enum: ["image", "audio", "file"] },
      name: String,
      mime: String,
      size: Number,
      durationSec: Number, // voice notes
    },
    clientId: { type: String, default: null }, // de-duplicates retries
    deliveredAt: { type: Date, default: null }, // reached the other person's device (socket connected, or their app fetched it)
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

MessageSchema.index({ conversationId: 1, createdAt: -1 });
MessageSchema.index({ conversationId: 1, clientId: 1 }, { unique: true, partialFilterExpression: { clientId: { $type: "string" } } });

// Optional retention: set MESSAGE_RETENTION_DAYS=90 to auto-delete old messages.
const days = Number(process.env.MESSAGE_RETENTION_DAYS || 0);
if (days > 0) MessageSchema.index({ createdAt: 1 }, { expireAfterSeconds: days * 86400 });

export default mongoose.model("Message", MessageSchema);
