import mongoose from "mongoose";

/** Running numbers that must never repeat (sample IDs, registration numbers). One document per counter name. */
const CounterSchema = new mongoose.Schema({
  _id: { type: String, required: true }, // e.g. "sample" or "reg:2026"
  seq: { type: Number, default: 0 },
});

export default mongoose.model("Counter", CounterSchema);
