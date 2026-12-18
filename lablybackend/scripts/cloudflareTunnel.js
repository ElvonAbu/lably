/**
 * scripts/cloudflareTunnel.js   (CHANGED (Claude, cloudflare-migration #1): NEW FILE. Replaces scripts/ngrokTunnel.js.)
 * ------------------------------------------------------------
 * Puts this computer on the internet through Cloudflare Tunnel, so a phone / Gmail / the iPhone app can reach it.
 * Cloudflare has no "You are about to visit..." warning page (ngrok's free plan has one that is BLANK on some devices).
 *
 * TWO MODES (needs the free `cloudflared` program: Mac `brew install cloudflared`, Windows `winget install Cloudflare.cloudflared`)
 *
 *  1) FIXED ADDRESS (recommended; the replacement for ngrok's fixed domain). In lablybackend/.env:
 *         CLOUDFLARE_TUNNEL_TOKEN=<token of a "named tunnel", see docs/CLOUDFLARE_TUNNEL.md>
 *         TUNNEL_URL=https://dev.yourdomain.com          # the public hostname you gave that tunnel
 *         TUNNEL_TARGET=frontend                          # tunnel the whole app (what you want for phone / native / push)
 *     The address never changes, so the installed iPhone app, push alerts, mic permission and logins keep working.
 *     Where traffic goes (127.0.0.1:5173) is set once in the Cloudflare dashboard (Public Hostname -> Service).
 *
 *  2) QUICK TUNNEL (no account, for a 5-minute test). Leave the two lines above out. You get a RANDOM
 *     https://<words>.trycloudflare.com address that is NEW on every start: fine for a browser test, but an installed
 *     app / the native app / push alerts are tied to one address and will not follow it.
 *
 * Either way it writes the address to the same temp state file utils/publicUrl.js reads, so offer-email accept links
 * and the "Call or message the patient" button pick it up by themselves (publicBaseUrl in .env still wins if set).
 * A health listener checks the address from the internet every NGROK_HEALTH_SECONDS (default 15) and prints UP / DOWN;
 * status also at http://127.0.0.1:4041/status.
 *
 * Optional .env: CLOUDFLARED_PROTOCOL=http2|quic|auto (default http2: plain TCP, which phone hotspots and strict
 * Wi-Fi handle better than QUIC/UDP), TUNNEL_TARGET=frontend (port NGROK_FRONTEND_PORT || 5173) or the small accept-page
 * server (port NGROK_LOCAL_PORT || 3001). (NGROK_TARGET still works as the old name of TUNNEL_TARGET.)
 */
import "dotenv/config";
import fs from "fs";
import http from "http";
import { spawn } from "child_process";
import { NGROK_STATE_FILE } from "../utils/publicUrl.js";

const TAG = "[tunnel]";
const log = (msg) => console.log(`${TAG} ${msg}`);

const frontendMode = (process.env.TUNNEL_TARGET || process.env.NGROK_TARGET) === "frontend";
const port = frontendMode ? Number(process.env.NGROK_FRONTEND_PORT) || 5173 : Number(process.env.NGROK_LOCAL_PORT) || 3001;
const healthPath = frontendMode ? "/api/ngrok-status" : "/ngrok-health";
const everyMs = Math.max(5, Number(process.env.NGROK_HEALTH_SECONDS) || 15) * 1000;
const protocol = String(process.env.CLOUDFLARED_PROTOCOL || "http2").trim().toLowerCase();

const token = String(process.env.CLOUDFLARE_TUNNEL_TOKEN || "").trim();
const fixedUrl = String(process.env.TUNNEL_URL || "").trim().replace(/\/$/, "");
const named = Boolean(token);

if (named && !/^https:\/\//i.test(fixedUrl)) {
  log("CLOUDFLARE_TUNNEL_TOKEN is set but TUNNEL_URL is missing (it must look like https://dev.yourdomain.com). No tunnel started.");
  process.exit(0);
}

const state = {
  provider: named ? "cloudflare (fixed address)" : "cloudflare (quick tunnel)",
  status: "starting", // starting | up | down
  url: null,
  latencyMs: null,
  checkedAt: null,
  startedAt: null,
  failures: 0,
  checks: 0,
  lastError: null,
};

function saveState() {
  try {
    fs.writeFileSync(NGROK_STATE_FILE, JSON.stringify(state, null, 2));
  } catch (e) {
    log(`could not write ${NGROK_STATE_FILE}: ${e.message}`);
  }
}

// A quick tunnel prints its address inside a box. cloudflared also mentions api.trycloudflare.com in some error lines: skip that one.
const URL_RE = /https:\/\/([a-z0-9-]+)\.trycloudflare\.com/gi;
function findQuickUrl(text) {
  for (const m of text.matchAll(URL_RE)) if (m[1].toLowerCase() !== "api") return m[0];
  return null;
}

let child = null;
let stopping = false;
let healthTimer = null;

function announce(url) {
  state.url = url;
  state.startedAt = new Date().toISOString();
  saveState();
  log("======================================================================");
  log(`tunnel open: ${url}  ->  127.0.0.1:${port}${frontendMode ? " (whole app)" : " (accept page only)"}`);
  if (!named) {
    log("QUICK tunnel: this address is NEW every start. The iPhone app, installed copies and push alerts will not follow it.");
    log("Use a fixed address for those: docs/CLOUDFLARE_TUNNEL.md");
  }
  log("======================================================================");
  setTimeout(healthCheck, 4000); // a new name needs a few seconds before it resolves everywhere
}

function start() {
  state.status = "starting";
  state.url = null; // a new run must never hand out an address that is not live
  state.startedAt = null;
  state.failures = 0;
  state.lastError = null;
  saveState();

  const args = ["tunnel", "--no-autoupdate", "--protocol", protocol];
  if (named) args.push("run");
  else args.push("--url", `http://127.0.0.1:${port}`);

  log(
    named
      ? `starting fixed-address tunnel ${fixedUrl} (forwarding is set in the Cloudflare dashboard; expected: 127.0.0.1:${port}) ...`
      : `starting quick tunnel to 127.0.0.1:${port} ...`
  );
  // The token goes in the environment (not on the command line) so it does not show up in `ps`.
  child = spawn("cloudflared", args, {
    stdio: ["ignore", "pipe", "pipe"],
    env: named ? { ...process.env, TUNNEL_TOKEN: token } : process.env,
  });

  let announced = false;
  const onData = (buf) => {
    const text = buf.toString();
    if (!announced) {
      if (named && /Registered tunnel connection/i.test(text)) {
        announced = true;
        announce(fixedUrl);
      } else if (!named) {
        const url = findQuickUrl(text);
        if (url) {
          announced = true;
          announce(url);
        }
      }
    }
    if (/\b(ERR|error)\b/i.test(text) && !announced) log(text.trim().split("\n").slice(-1)[0].slice(0, 220));
  };
  child.stdout.on("data", onData);
  child.stderr.on("data", onData);

  child.on("error", (e) => {
    if (e.code === "ENOENT") {
      log("the `cloudflared` program is not installed, so no tunnel is started. (Frontend and backend are unaffected.)");
      log("Install it once:  Mac: brew install cloudflared   |   Windows: winget install Cloudflare.cloudflared");
      process.exit(0);
    }
    log(`could not start cloudflared: ${e.message}`);
  });

  child.on("exit", (code, signal) => {
    // Ctrl+C reaches cloudflared and this script at the same moment: wait a beat so our own shutdown wins the race.
    setTimeout(() => {
      if (stopping) return;
      state.status = "down";
      state.url = null;
      state.lastError = `cloudflared stopped (${signal || `code ${code}`})`;
      saveState();
      log(`cloudflared stopped (${signal || `code ${code}`}); starting it again in 5 s${named ? "" : " (the quick address will be NEW)"}`);
      setTimeout(start, 5000);
    }, 400);
  });
}

async function healthCheck() {
  if (!state.url || stopping) return;
  const started = Date.now();
  state.checks += 1;
  try {
    const res = await fetch(`${state.url}${healthPath}`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const wasUp = state.status === "up";
    state.status = "up";
    state.latencyMs = Date.now() - started;
    state.failures = 0;
    state.lastError = null;
    state.checkedAt = new Date().toISOString();
    if (!wasUp) log(`UP   ${state.url}  (${state.latencyMs} ms)`);
    else if (state.checks % 20 === 0) log(`still up  ${state.latencyMs} ms  (${state.checks} checks)`);
  } catch (e) {
    state.failures += 1;
    state.lastError = e.message;
    state.checkedAt = new Date().toISOString();
    // Never re-open the tunnel on a failed check: a quick tunnel would change address, and a named one needs no help.
    // The tunnel is only restarted when the cloudflared program itself stops (see "exit" above).
    if (state.status === "up") {
      state.status = "down";
      log(`DOWN ${state.url}  (${e.message})`);
    } else if (state.failures === 3) {
      log(`not reachable yet from the internet (${e.message}).${named ? " Check the tunnel's Public Hostname in the Cloudflare dashboard points at 127.0.0.1:" + port + "." : " Check the internet connection / VPN."}`);
    }
  }
  saveState();
}

http
  .createServer((req, res) => {
    if (req.url === "/status" || req.url === "/") {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify(state, null, 2));
    } else {
      res.statusCode = 404;
      res.end("Not found");
    }
  })
  .on("error", () => {})
  .listen(4041, "127.0.0.1", () => log("health status: http://127.0.0.1:4041/status"));

const shutdown = () => {
  stopping = true;
  clearInterval(healthTimer);
  try {
    state.status = "down";
    state.url = null; // a stopped tunnel must not keep handing out its address
    saveState();
    child?.kill();
  } catch {
    /* ignore */
  }
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
process.on("exit", () => child?.kill());

start();
healthTimer = setInterval(healthCheck, everyMs);
