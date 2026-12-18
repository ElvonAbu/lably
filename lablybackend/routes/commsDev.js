import express from "express";
import mongoose from "mongoose";
import verifySupabaseAuth from "../middlewares/verifySupabaseAuth.js";
import supabaseAdmin from "../config/supabaseAdmin.js";
import ScientistOps from "../models/ScientistOps.js";
import TestRequest from "../models/TestRequest.js";

/**
 * DEV ONLY: mounted at /comms-dev outside production. Every route needs a normal login.
 *
 *   POST /comms-dev/quick-test  { scientistEmail }
 *     One-button setup for testing chat + calls with two accounts:
 *       - YOU (the logged-in account) become the patient of a new test job already in "Matched"
 *       - the account with `scientistEmail` is linked to a scientist record and assigned to it
 *     Returns { jobId }. Both accounts can then chat / call on that job.
 *
 *   POST /comms-dev/link-me/:scientistId
 *     Link YOUR account to an existing seeded scientist (older, manual way).
 */
const router = express.Router();

router.post("/quick-test", verifySupabaseAuth, async (req, res) => {
  try {
    const email = String(req.body?.scientistEmail || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ message: "Type the email of your second account" });
    if (email === String(req.email || "").toLowerCase()) {
      return res.status(400).json({ message: "Use a DIFFERENT account for the scientist side" });
    }

    // find the second account in Supabase (dev: scan the first pages of users)
    let other = null;
    for (let page = 1; page <= 5 && !other; page += 1) {
      const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) throw error;
      other = data.users.find((u) => (u.email || "").toLowerCase() === email) || null;
      if (data.users.length < 200) break;
    }
    if (!other) return res.status(404).json({ message: `No account found for ${email}. Sign up with it first.` });

    // scientist record for that account (offline + unavailable so real matching never picks it)
    let sci = await ScientistOps.findOne({ supabaseUserId: other.id });
    if (!sci) {
      sci = await ScientistOps.create({
        displayName: "Test Scientist",
        email,
        supabaseUserId: other.id,
        latitude: 6.4541,
        longitude: 3.3947,
        isOnline: false,
        isAvailable: false,
      });
    }

    const job = await TestRequest.create({
      supabaseUserId: req.user.id,
      email: req.email,
      patientid: new mongoose.Types.ObjectId(),
      proceedMode: "test",
      selectedTests: ["DEV"],
      resolvedTests: ["DEV"],
      patientSnapshot: { fullname: "Test Patient", gender: "N/A" },
      location: { lat: 6.4541, lng: 3.3947, address: "Dev test job" },
      Status: "Matched",
      scientistId: sci._id,
      scientistSnapshot: { displayName: sci.displayName, email: sci.email },
    });

    res.status(201).json({
      ok: true,
      jobId: String(job._id),
      scientist: { id: String(sci._id), displayName: sci.displayName, email },
    });
  } catch (e) {
    console.error("quick-test:", e);
    res.status(500).json({ message: e.message });
  }
});

// Your matched jobs (as patient or as scientist), newest first: lets the phone pick the job without typing an id.
router.get("/my-jobs", verifySupabaseAuth, async (req, res) => {
  try {
    const sci = await ScientistOps.find({ supabaseUserId: req.user.id }).select("_id").lean();
    const jobs = await TestRequest.find({
      Status: { $in: ["Matched", "Approved"] },
      $or: [{ supabaseUserId: req.user.id }, { scientistId: { $in: sci.map((s) => s._id) } }],
    })
      .sort({ _id: -1 })
      .limit(5)
      .select("supabaseUserId Status")
      .lean();
    res.json({
      jobs: jobs.map((j) => ({ id: String(j._id), role: j.supabaseUserId === req.user.id ? "patient" : "scientist", status: j.Status })),
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post("/link-me/:scientistId", verifySupabaseAuth, async (req, res) => {
  const s = await ScientistOps.findByIdAndUpdate(
    req.params.scientistId,
    { $set: { supabaseUserId: req.user.id, email: req.email } },
    { returnDocument: "after" }
  );
  if (!s) return res.status(404).json({ message: "scientist not found" });
  res.json({ ok: true, scientist: { id: s._id, displayName: s.displayName, supabaseUserId: s.supabaseUserId } });
});

export default router;
