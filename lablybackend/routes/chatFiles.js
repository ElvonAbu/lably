import express from "express";
import mongoose from "mongoose";
import ChatFile from "../models/ChatFile.js";
import { verifyChatFile } from "../utils/chatFileSig.js";

/**
 * routes/chatFiles.js   (mounted at /chat-files, NO login header needed: the link is signed)
 *   GET /chat-files/:fileId?exp=..&sig=..
 * The signed link is only ever created inside the logged-in chat routes (routes/conversations.js),
 * so only people in the chat have one, and it stops working after a few hours (the chat hands out a fresh one).
 * Supports Range requests: iPhone Safari will not play voice notes without them.
 */
const router = express.Router();

const INLINE = /^(image|audio)\//;

router.get("/:fileId", async (req, res) => {
  try {
    const { fileId } = req.params;
    if (!mongoose.isValidObjectId(fileId) || !verifyChatFile(fileId, req.query.exp, req.query.sig)) {
      return res.status(403).json({ message: "link_expired" });
    }
    const f = await ChatFile.findById(fileId).select("name mime size data");
    if (!f) return res.status(404).json({ message: "not_found" });

    const total = f.data.length;
    const safeName = encodeURIComponent(f.name || "file");
    res.set({
      "Content-Type": f.mime,
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
      "Cross-Origin-Resource-Policy": "cross-origin",
      "Content-Disposition": `${INLINE.test(f.mime) ? "inline" : "attachment"}; filename*=UTF-8''${safeName}`,
    });

    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || "");
    if (m && (m[1] || m[2])) {
      let start = m[1] ? Number(m[1]) : Math.max(total - Number(m[2]), 0);
      let end = m[1] && m[2] ? Number(m[2]) : total - 1;
      end = Math.min(end, total - 1);
      if (start > end || start >= total) {
        res.set("Content-Range", `bytes */${total}`);
        return res.status(416).end();
      }
      res.status(206).set({ "Content-Range": `bytes ${start}-${end}/${total}`, "Content-Length": end - start + 1 });
      return res.end(f.data.subarray(start, end + 1));
    }

    res.set("Content-Length", total);
    return res.end(f.data);
  } catch (err) {
    console.error("chat-files error:", err);
    return res.status(500).json({ message: "server_error" });
  }
});

export default router;
