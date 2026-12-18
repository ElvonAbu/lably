import Counter from "../models/Counter.js";
import patientdetails from "../models/patientdetails.js";
import { formatRegNo, formatSampleId } from "./idFormats.js";

/** Atomic: two bookings at the same moment can never get the same number. */
async function nextSeq(name) {
  const c = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: "after" });
  return c.seq;
}

/** A new sample ID for a booking, e.g. LABLY001NG. */
export async function newSampleId() {
  return formatSampleId(await nextSeq("sample"));
}

/**
 * The patient's registration number (e.g. 202601), created the first time it is needed
 * and kept for good: the same patient record always shows the same number.
 */
export async function ensureRegNo(patient) {
  if (patient.regNo) return patient.regNo;

  const year = new Date().getFullYear();
  const regNo = formatRegNo(year, await nextSeq(`reg:${year}`));
  const saved = await patientdetails.findOneAndUpdate(
    { _id: patient._id, regNo: null }, // only if nobody gave it one in the meantime
    { $set: { regNo } },
    { returnDocument: "after" }
  );
  if (saved) return saved.regNo;

  const fresh = await patientdetails.findById(patient._id).select("regNo").lean();
  return fresh?.regNo ?? regNo;
}
