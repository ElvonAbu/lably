import mongoose from "mongoose";

/** One conversation per TestRequest (job). Created lazily once the job is Matched. */
const ConversationSchema = new mongoose.Schema(
  {
    testRequestId: { type: mongoose.Schema.Types.ObjectId, ref: "TestRequest", required: true, unique: true },
    patientUserId: { type: String, required: true, index: true },
    scientistId: { type: mongoose.Schema.Types.ObjectId, ref: "ScientistOps", default: null },
    lastMessageAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export default mongoose.model("Conversation", ConversationSchema);
