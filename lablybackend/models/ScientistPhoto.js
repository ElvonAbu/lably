import mongoose from "mongoose";

/** A scientist's profile photo (max 3 MB). Served publicly by routes/scientistPhotos.js; the id is unguessable and changes with every upload. */
const ScientistPhotoSchema = new mongoose.Schema(
  {
    scientistId: { type: mongoose.Schema.Types.ObjectId, ref: "ScientistOps", required: true, index: true },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export default mongoose.model("ScientistPhoto", ScientistPhotoSchema);
