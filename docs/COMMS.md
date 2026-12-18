# LABLY chat + in-app audio calls

Already merged into this project. This page = setup + how to test.

See `MERGE_LOG.md` sections 13-18 for the file list.

## Install
npm run install:all      (adds livekit-server-sdk and livekit-client)

## .env (lablybackend): placeholders are already at the bottom; fill in from your LiveKit Cloud project
LIVEKIT_URL=wss://YOUR-PROJECT.livekit.cloud
LIVEKIT_API_KEY=...
LIVEKIT_API_SECRET=...
# optional
CALL_RING_SECONDS=40          # how long a call rings
CALL_MAX_MINUTES=180          # safety cap
MESSAGE_RETENTION_DAYS=90     # auto-delete old messages
REDIS_URL=redis://...         # only when running >1 server (npm i @socket.io/redis-adapter redis)

## Easy test (about 5 minutes)
(Updated: the test page now lists your matched jobs, so the second device just taps one; see MERGE_LOG 13.20 for the full two-device walkthrough.)
You need: LiveKit keys in `lablybackend/.env`, the app running (`npm run dev`), and TWO accounts (sign up a second email if you only have one).

1. Computer, account A: open `/call-test` (e.g. https://localhost:5173/call-test).
2. Type account B's email, tap "Create test job". A link appears.
3. Second device (phone, or an incognito window), log in as account B, THEN open that link.
   For a phone use the https tunnel (Cloudflare) address that `npm run dev` prints; phones only allow the microphone on https.
4. On either device tap "Call". The other device rings; tap the green button.
5. Talk. Read the numbers (green = good). Tap "End" on either side: both drop.
6. Tap "Chat" on both and send a message.

Tips: for a first check of the wiring you can use two windows on one computer (normal + incognito) but wear headphones,
otherwise you will hear echo. For real audio quality use the phone. Calls ring only while the app is open on the other device.

Which device is the scientist? The ACCOUNT decides, not the address. Whoever is logged in as the second account (the one you typed in
Step 1) is the scientist, on any device or URL (LAN address, tunnel, or localhost). The account that pressed "Create test job" is the patient.
The test page shows "You are the: patient / scientist" and "Realtime: connected (...)" so you can confirm both.
If a device shows "NOT connected", calls and chat still work through backup polling (a little slower). Tap "Copy log" and send it for diagnosis.

Troubleshooting: "calls_not_configured" = LiveKit keys missing; "Use a DIFFERENT account" = same email twice;
"No account found" = sign up the second email first; no sound = tap "Tap to turn on call audio".

## TURN relay and low-bitrate audio (LiveKit calls)

**What it does.** Some phones cannot connect straight to each other (strict mobile-carrier NAT, or a network that
blocks UDP). A TURN server relays the audio so the call still connects. The backend (`services/turn.js`) asks your
TURN provider for short-lived credentials and sends them with the call's join data; the app passes them to LiveKit.
No TURN password is ever stored in the app. Daily and Agora run their own relay and ignore this.

**Set it up (free, pick one).** In `lablybackend/.env` fill ONE of the options in the "TURN relay" block:
Cloudflare Realtime TURN, Metered / Open Relay, or your own coturn (always-free cloud VM). Then restart the
backend and run `npm run check:turn` (from `lablybackend/`): it shows what the provider returned and warns if there
is no TCP/TLS relay (needed for networks that block UDP). Free allowances change, so check the provider's current limits.
The call test page also shows a line `TURN: <provider>` under LiveKit.

**Startup line.** When the backend starts it prints one line, like "Google Connected" and "Mapbox Connected":
`TURN Connected (static: global.relay.metered.ca:80 over UDP, 85 ms)` means the relay accepted our login;
`TURN DOWN: <why>` means it did not (calls then use LiveKit's own relay); `TURN RECOVERED` when it comes back;
`TURN not set up` when no keys are filled in. It is re-checked every 10 minutes (`TURN_CHECK_MINUTES`, 0 = only at start) and a line is
printed only when the state changes. The check is the login handshake only (a few hundred bytes, `services/turnProbe.js`), with no audio
through the relay, so it uses nothing from the free allowance. `npm run check:turn` runs the same check.

**Prove it works on a phone.**
1. Set `TURN_FORCE_RELAY=true`, restart the backend, make a call between two phones (one on mobile data).
2. If the call connects, the relay works. In the call quality record, `relay` should say yes (measured by `comms/pcTap.js`).
3. Set `TURN_FORCE_RELAY=false` and restart. Normal calls then use a direct path when possible and the relay when not.

If the provider is down or the keys are wrong, the call is not blocked: no TURN is sent and LiveKit's own relay is used
(the app's call log says "TURN relay: none sent"). When TURN is sent, it replaces LiveKit's built-in relay list for that
call, which is why the check script and the force-relay test matter.

**Audio settings** (top of `Frontend-main/src/comms/providers/livekit.js`):
| setting | value | meaning |
|---|---|---|
| `MAX_BITRATE` | 20 000 | Opus voice at ~20 kbps (clear speech, works on weak 3G) |
| `DTX` | true | nothing is sent during silence |
| `RED` | false | no packet duplication (it roughly doubles the data); Opus's built-in loss recovery is used |

The microphone is opened as mono (`utils/audioMode.js`). Agora's backup path uses `speech_standard` (24 kbps voice).
Daily has no simple bitrate setting, so it is unchanged.

## Comparing providers (LiveKit, Daily, Agora)
Add keys for the ones you want to try; any provider without keys shows "no keys yet" and stays disabled, so you can add them one at a time.
Put them in `lablybackend/.env` (placeholders are already at the bottom), restart the backend, and run `npm run install:all` once.

| Provider | .env keys | Where to get them |
|---|---|---|
| LiveKit | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | LiveKit Cloud project |
| Daily | `DAILY_API_KEY`, `DAILY_PAYMENT_ADDED=true` | Daily dashboard > Developers. REMINDER: Daily needs a payment method on the account before calls work; Daily stays switched off until you set `DAILY_PAYMENT_ADDED=true` |
| Agora | `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE` | Agora console. Leave the certificate empty ONLY if the project is in "testing mode" (no tokens) |

How to switch: on `/call-test`, tap a provider chip, then Call. The CALLER's choice is used by both devices. Run one call per provider.
Fair comparison: every provider receives the same microphone input (same echo cancellation / noise suppression), and the numbers are
read from the browser's own WebRTC stats the same way for all of them. Each provider still uses its own default audio bitrate/codec settings.
After each call both devices save their numbers; tap a 1-5 rating for how it SOUNDED. The page shows an average table per provider.
"MOS" is an estimate computed from delay, jitter and loss. Trust your ears first, the numbers second.
Same test conditions matter: same two devices, same network, same distance, similar time of day.

### Staying inside the free allowances
Order used when a call does not name a provider: **LiveKit (main), Agora, then Daily**. At the time of writing LiveKit's free plan includes 5,000
participant-minutes a month and Agora's includes 10,000; check your dashboards, they can change. A 1:1 call uses 2 participant-minutes per minute.
`LIVEKIT_BUDGET_MINUTES` / `AGORA_BUDGET_MINUTES` in `.env` hold your limits: the test page shows minutes used this month per provider (estimated from
our own call log; the provider dashboard is the real number), and calls that do not name a provider skip one that is within 5% of its limit.
Saving minutes: test calls auto-end after 60 s (selector on `/call-test`), a call ends 45 s after the other side leaves, calls are capped by `CALL_MAX_MINUTES`,
and nobody joins a provider until the callee has answered.

## Calls and chat for a scientist who accepted from the EMAIL link (no app login)
1. Make a real request as the patient (account A) in the app and let the offer email go to your scientist address.
2. Open the email, tap the accept link, tap "Accept this test". The confirmation page now has a **Call or message the patient** button
   (opening the email link again later shows the same page).
3. That button opens `/scientist-job` on the frontend. Keep it open: it rings for incoming calls, and has Call patient / Message patient.
4. The patient calls from the found card ("Contact Scientist" / "In-app message") or from `/call-test?job=<jobId>` to choose a provider.
Dev: the button points at this same host on port 5173 (e.g. https://172.20.10.5:5173). Behind the tunnel or in production set `FRONTEND_URL` in `lablybackend/.env`.
The link carries a signed 12-hour session for that scientist; it only works for jobs they are matched to.

## Not included (needs accounts/native work)
Ringing when the app is closed or the phone is locked (PWA web push, or Capacitor + PushKit/CallKit + FCM).
The single hook is services/pushHook.js. Calls ring only while the app is open.
