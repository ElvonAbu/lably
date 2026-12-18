/**
 * scripts/tunnelCheck.js   (CHANGED (Claude, cloudflare-migration #2): NEW FILE)
 * ------------------------------------------------------------
 * `npm run tunnel:check`  (while `npm run dev` / `npm run phone` is running)
 * Tests the PUBLIC address the way a phone uses it, so you can see WHICH part fails when calls / voice notes misbehave:
 *   1. the address reaches your app            (everything)
 *   2. realtime over long-polling               (chat + call ringing fall back to this)
 *   3. realtime over WEBSOCKET                  (what chat + call ringing normally use; some networks/tunnels break only this)
 *   4. a voice-note-sized upload (3 MB)         (voice notes / photos / PDFs are sent as one raw upload)
 * Usage: npm run tunnel:check            (uses TUNNEL_URL, or the address the running tunnel wrote)
 *        npm run tunnel:check -- https://something.example.com
 * Needs TUNNEL_TARGET=frontend (it tests the whole app, not just the accept page).
 */
import "dotenv/config";
import { readNgrokState } from "../utils/publicUrl.js";

const arg = process.argv[2];
const base = String(arg || process.env.TUNNEL_URL || readNgrokState()?.url || "").trim().replace(/\/$/, "");
const frontendMode = (process.env.TUNNEL_TARGET || process.env.NGROK_TARGET) === "frontend";

if (!base) {
  console.log("No tunnel address found. Start the tunnel first (npm run dev / npm run phone), or pass one: npm run tunnel:check -- https://...");
  process.exit(1);
}
if (!frontendMode && !arg) {
  console.log("TUNNEL_TARGET=frontend is not set, so the tunnel only serves the accept page and there is no realtime/upload to test.");
  console.log("Add TUNNEL_TARGET=frontend to lablybackend/.env, restart, and run this again.");
  process.exit(1);
}

const results = [];
const run = async (name, hint, fn) => {
  const t = Date.now();
  try {
    const detail = await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}  (${Date.now() - t} ms)${detail ? "  " + detail : ""}`);
  } catch (e) {
    results.push({ name, ok: false });
    console.log(`FAIL  ${name}  (${Date.now() - t} ms)  ${e.message}`);
    console.log(`      -> ${hint}`);
  }
};

console.log(`Testing ${base}\n`);

await run("address reaches the app", "The tunnel is down, or forwards to the wrong port (it must be 127.0.0.1:5173 for the whole app).", async () => {
  const res = await fetch(`${base}/api/ngrok-status`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return "backend answered";
});

await run("realtime: long-polling", "/socket.io is not reaching the backend. Is the backend running, and is the tunnel pointing at the web server?", async () => {
  const res = await fetch(`${base}/socket.io/?EIO=4&transport=polling`, { signal: AbortSignal.timeout(10_000) });
  const text = await res.text();
  if (!res.ok || !text.startsWith("0{")) throw new Error(`HTTP ${res.status}, body: ${text.slice(0, 60)}`);
});

await run("realtime: WEBSOCKET", "Websocket is blocked on this path while polling works: chat and call ringing will be slow or flaky. Try CLOUDFLARED_PROTOCOL=http2 (default) and check VPNs / proxies.", async () => {
  let WS = globalThis.WebSocket;
  if (!WS) WS = (await import("ws")).default;
  const url = `${base.replace(/^http/i, "ws")}/socket.io/?EIO=4&transport=websocket`;
  await new Promise((resolve, reject) => {
    const ws = new WS(url);
    const timer = setTimeout(() => done(reject, new Error("no answer within 8 s")), 8000);
    let settled = false; // closing the socket fires onclose again: only the first outcome counts
    const done = (fn, v) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      fn(v);
    };
    ws.onmessage = (ev) => (String(ev.data ?? ev).startsWith("0{") ? done(resolve) : done(reject, new Error("unexpected first message")));
    ws.onerror = () => done(reject, new Error("connection refused / upgrade failed"));
    ws.onclose = (ev) => done(reject, new Error(`closed before the handshake (code ${ev?.code ?? "?"})`));
  });
});

await run("voice-note sized upload (3 MB)", "Uploads of this size do not get through. Voice notes, photos and PDFs fail. (A 413 means a size limit; a 5xx / timeout means the tunnel dropped it.)", async () => {
  // No login on purpose: the server must answer 401/403/404 (it SAW the whole upload). 413 or a 5xx / timeout is a failure.
  const res = await fetch(`${base}/api/conversations/000000000000000000000000/attachments?name=check.webm`, {
    method: "POST",
    headers: { "Content-Type": "audio/webm" },
    body: new Uint8Array(3 * 1024 * 1024),
    signal: AbortSignal.timeout(30_000),
  });
  if (![401, 403, 404].includes(res.status)) throw new Error(`HTTP ${res.status}`);
  return `server answered ${res.status} (expected without login)`;
});

const bad = results.filter((r) => !r.ok).length;
console.log(bad ? `\n${bad} of ${results.length} checks FAILED. Fix the first FAIL above, then run it again.` : "\nAll checks passed: this address carries realtime, websocket and voice-note uploads.");
process.exit(bad ? 1 : 0);
