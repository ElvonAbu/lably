# Cloudflare Tunnel (replaces ngrok)   <!-- CHANGED (Claude, cloudflare-migration #4): NEW FILE -->

`npm run dev` / `npm run phone` start the backend, the frontend and a **Cloudflare tunnel** (`scripts/cloudflareTunnel.js`).
It gives your computer a public https address so a phone, Gmail, the installed iPhone app and push alerts can reach it.
Unlike ngrok's free plan there is **no "You are about to visit..." warning page** (that page is blank on some devices, which
is why the email Accept link looked like a white page).

Install the free `cloudflared` program once: Mac `brew install cloudflared`, Windows `winget install Cloudflare.cloudflared`.

## Why a FIXED address matters (read this)
ngrok gave you one fixed domain. Many things are tied to ONE address: the **iPhone app** (`Frontend-main/capacitor.config.json`
loads a fixed URL), an app installed to the Home Screen, **push alerts**, **microphone permission** (calls, voice notes),
and your **login**. A Cloudflare *quick* tunnel (no setup) gets a RANDOM address every start, so all of those break each time.
Use a **named tunnel** with your own hostname (below) for everything except a 5-minute browser test.

## Set up a fixed address (about 10 minutes, free plan)
You need a domain whose DNS is on Cloudflare (for example a subdomain of the domain you already own, such as `dev.<yourdomain>`).
1. Cloudflare dashboard -> **Zero Trust** -> **Networks -> Tunnels** -> **Create a tunnel** -> **Cloudflared**, name it `lably-dev`.
2. On the next screen copy the long **token** (the text after `--token` / `service install`). Do NOT run the service install.
3. Open the tunnel's **Public Hostname** tab -> add: subdomain `dev`, your domain, **Service: HTTP**, **URL: `127.0.0.1:5173`**.
4. In `lablybackend/.env` add (see `lablybackend/.env.cloudflare.example`):

       CLOUDFLARE_TUNNEL_TOKEN=<the token>
       TUNNEL_URL=https://dev.yourdomain.com
       TUNNEL_TARGET=frontend

   Remove `publicBaseUrl` if you set one (it overrides the tunnel address), and the old `NGROK_*` lines.
5. `Frontend-main/capacitor.config.json`: set `server.url` to your `TUNNEL_URL`, then `npx cap sync ios` and press Run in Xcode (docs/NATIVE.md).
6. If you restrict API keys by website: allow `https://dev.yourdomain.com` for the **Google Maps key** (Google Cloud -> Credentials)
   and the **Mapbox token** (URL restrictions), and add it to **Supabase -> Auth -> URL Configuration** if you use a redirect list.
7. `npm run dev` or `npm run phone`. You should see `[tunnel] tunnel open: https://dev.yourdomain.com` then `UP`.
   Open that address on the computer AND the phone, log in again (logins are per address), allow the microphone and alerts once.

## Quick tunnel (no account, random address)
Leave `CLOUDFLARE_TUNNEL_TOKEN` and `TUNNEL_URL` out. The tunnel prints `https://<words>.trycloudflare.com`; it is new every start.
Good for: testing the email Accept link in a browser. Not good for: the iPhone app, installed copies, push alerts.

## When calls or voice notes misbehave: `npm run tunnel:check`
Run it while the app is running. It tests the PUBLIC address like a phone does: reaches the app, realtime over long-polling,
realtime over WEBSOCKET, and a 3 MB voice-note-sized upload, and tells you which one fails. Needs `TUNNEL_TARGET=frontend`.
Also useful: `/call-test` (see docs/CALL_TEST_SHEET.md) shows the call's own numbers.

## .env reference
| Setting | Meaning |
|---|---|
| `CLOUDFLARE_TUNNEL_TOKEN` + `TUNNEL_URL` | Fixed-address mode (both needed). |
| `TUNNEL_TARGET=frontend` | Tunnel the whole app (phone / native / push). Without it only the accept page is exposed. (`NGROK_TARGET` still works as the old name.) |
| `CLOUDFLARED_PROTOCOL` | `http2` (default, TCP: best on phone hotspots / strict Wi-Fi), `quic` or `auto`. |
| `NGROK_HEALTH_SECONDS` | Seconds between health checks (default 15). Old name kept. |
| `NGROK_FRONTEND_PORT` / `NGROK_LOCAL_PORT` | Ports (5173 / 3001). Old names kept. |

Status any time: `http://127.0.0.1:4041/status` or `https://localhost:3000/ngrok-status` (old route name kept).
For real scientists: deploy the backend and set `publicBaseUrl` (docs/DEPLOY.md); a tunnel is for development.

## Calls or voice notes: "I can't hear the other side"   <!-- CHANGED (Claude, audio-check #2) -->
That is a microphone / recording / speaker problem on one device, not the tunnel. Find which one:
1. On EACH device (phone, Mac) open `https://<your tunnel address>/audio-check.html` in the normal browser and run steps 1-3.
   Step 1 = does the microphone hear you. Step 2 = does a voice note record with sound ("like the app" uses the app's own recording path).
   Step 3 = can the device play sound. Tap **Copy results** and send them.
2. During a call on `/call-test`: watch **Your mic level** (should move when you talk) and **Their voice level** on the other device.
3. System checks: Mac > System Settings > Privacy & Security > Microphone (browser ticked) and Sound > Input (right microphone, level up);
   iPhone > Settings > Safari (or Chrome) > Microphone, and the silent switch OFF. A new address = a new permission prompt: tap Allow.
`audio-check.html` lives in `Frontend-main/public/`; delete it before a real production build.
