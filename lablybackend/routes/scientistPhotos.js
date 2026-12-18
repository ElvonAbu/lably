import express from "express";
import mongoose from "mongoose";
import ScientistPhoto from "../models/ScientistPhoto.js";

/**
 * routes/scientistPhotos.js   (mounted at /scientist-photos)
 *   GET /scientist-photos/:photoId     the picture itself (public: it is shown in the patient's <img>)
 * Uploading is POST /scientist-ops/photo (routes/scientistOps.js).
 * Every upload gets a new id, so the browser can keep a copy for a long time.
 */
const router = express.Router();

router.get("/:photoId", async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.photoId)) return res.status(404).end();
    const p = await ScientistPhoto.findById(req.params.photoId).select("mime size data");
    if (!p) return res.status(404).end();
    res.set({
      "Content-Type": p.mime,
      "Content-Length": p.data.length,
      "Cache-Control": "public, max-age=86400, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    res.end(p.data);
  } catch (err) {
    console.error("scientist-photos error:", err);
    res.status(500).end();
  }
});

export default router;
