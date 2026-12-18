# Merge log

Sources: `Lably-ready3.zip` (newer frontend, called **ready3**) and `lably-na-collabo-api-2_1.zip` (newer backend with matching, called **api2**).

## 1. Merge
Base = api2 (its backend is a strict superset of ready3's). ready3's newer frontend was laid over it.
Everything else in api2 was left untouched, including both `.env` files (the frontend `.env` is ready3's, the backend `.env` is api2's).

Taken from ready3 (newer frontend):
- `Frontend-main/src/App.jsx`, `layouts/` (MapLayout), `context/MapContext.jsx` (one persistent map)
- `pages/Home.jsx`, `pages/LocationSearch.jsx`
- `components/Map/` (Map.jsx, Map.css, PuckPin.jsx, RiderMarker.jsx)
- `components/RequestStatusCard/`, `ScientistFoundCard/`, `NoScientistFoundCard/`, `PuckLocationBadge/`, `ChooseTestCard`, `SymptomsCard`, `Footer`
- `hooks/UseReportHeight.js`, `utils/getAccuratePosition.js`, `utils/requestSearch.js`, `icons/FirstAidIcon.jsx`, 4 new SVGs
- `certs/dev-cert.pem`, `certs/dev-key.pem` (newer)
- `Frontend-main/.env`

Kept from api2: whole `lablybackend/`, `START_HERE.md`, `Frontend-main/package.json` + lock (has `socket.io-client`), `hooks/useJobRealtime.js`, `hooks/useCountUp.js`, and the real-booking API calls (`getTestRequest`, `acceptTestRequest`) in `api/testRequestApi.js`.

Not carried over: `Frontend-main/src.zip` (stray archive in ready3).

Wiring (ready3's screens now use api2's real backend instead of the mock placeholders):
- `LocationSearch.jsx`: phase (searching / found / not-found), scientist count, countdown and matched scientist come from the real booking.
- `RequestStatusCard.jsx`: ready3's UI (notes, tests) + api2's real count-up and server countdown; its `.css` regained api2's count animation.
- Removed the dev placeholders `hooks/UseSimulatedRiders.js` and `hooks/UseScientistMatch.js` (they are replaced by the real data).
- `hooks/useJobRealtime.js`: now clears the previous job when a new booking starts.

## 2. Bug: OTP failed but the user was saved and counted as "existing"
Cause: `signup()` created the Supabase user and the MongoDB user first, then sent the OTP. If the email failed, both records stayed, and the next attempt hit "User already exists".
`lablybackend/middlewares/signup.js`:
- If the OTP email fails (or anything fails afterwards), everything THIS request created in MongoDB and Supabase is rolled back.
- "Already exists" now means verified in MongoDB AND present in Supabase. An unverified leftover is resumed: ids are re-linked, the typed password is applied, a new OTP is sent.
- If MongoDB creation fails after Supabase was created, Supabase is rolled back too.
- Old OTP codes for the email are deleted before the new one is saved.
- `sendotp()` returns the real Resend error; outside production the 500 response includes `reason`. Startup warning if `resendkey` is missing.

New `lablybackend/scripts/syncUsers.js` + `npm run sync:users` (in `package.json`): reconciles MongoDB and Supabase by email. Dry run by default; `--apply` fixes ids and creates missing MongoDB users; `--apply --purge-unverified` also deletes never-verified MongoDB orphans. It never deletes anything from Supabase.

## 3. Live scientists on the map
Backend:
- `GET /testrequest/:id/scientists` (owner only): every online, available scientist within the matching cap (3.5 km by default), each with a live distance to the patient, plus `assigned` (the scientist who accepted).
- `PATCH /scientist-ops/location`: the scientist app reports its live position.
Frontend:
- `hooks/useNearbyScientists.js` polls the endpoint every 3 s; `hooks/useLiveRequest.js` combines it with the booking state.
- `Map.jsx`: a rider is drawn only once its position is inside the visible map (above the bottom sheet). While searching the map slowly zooms out, so scientists pop up as the view reaches them. As many as the backend returns.
- `RiderMarker.jsx` + `Map.css`: live distance chip ("850 m", "1.2 km") under each scientist; positions glide between updates.
- `ScientistFoundCard.jsx`: shows the live distance after the match.
- New `utils/formatDistance.js`.

## 4. Round 2
Login (only verified accounts can log in)
- The frontend logs in straight with Supabase (`LoginForm.jsx`), not through the backend `/login`, so the block is enforced at Supabase: new accounts are created UNCONFIRMED (`email_confirm: false` in `signup.js`) and Supabase refuses the password until the OTP step confirms them (`otp.js` already did that).
- `login.js` also returns 403 `EMAIL_NOT_VERIFIED` for unverified accounts. `LoginForm.jsx` shows a clear message.
- An older unverified leftover that was already confirmed is deleted and re-created unconfirmed the next time that email signs up.

No coverage (backend)
- `TestRequest.noCoverage = { reason, missing: ["scientist"|"hub"], message }` is saved together with Status `NoCoverage`. `Waitlist` gets `reason`, `missing`, `confirmedByUser`.
- The backend puts a no-coverage request on the waitlist by itself (also for "no hub", which used to skip it). `POST /testrequest/:id/waitlist` only confirms it.
- Fail fast: no hub, or nobody online + idle in range, ends as NoCoverage immediately instead of after 48 s. `MATCH_EARLY_NO_COVERAGE=false` turns that off.
- Cancel works for Matched requests too (scientist released and told) and is safe to call twice.
- `PATCH /testrequest/:id/details` saves notes and re-resolves changed tests (Pending / Searching / Matched). Create accepts `notes`.
- Speed: patient lookup and hub search run together; hubs are road-checked in parallel.

No coverage (frontend)
- The Oops card names the reason (scientist / hub / scientist and hub) and the waitlist text says "as soon as a scientist is available", "a hub is available", or "a scientist and hub are available". Join the waitlist calls the backend.
- Glitch fix: a new booking cleared the old booking id only after the server answered, so the previous "Oops" showed meanwhile. The id is now cleared at once.
- Back from the search screen and Log out now cancel a running search (a no-coverage request stays on the waitlist). Log out also clears local session data if Supabase is unreachable.
- Notes are saved while typing; removing a test or "Add test" updates the running request instead of starting a second one.

## 5. Round 3: scientists on the map
- The map keeps the original slow, linear zoom-out (same start zoom, same 48 s motion). Only where it ENDS changed: it now ends wide enough to cover the backend's matching distance (`radiusM` from `GET /testrequest/:id/scientists`, i.e. `MATCH_MAX_PATIENT_M`, 3.5 km by default). Until that is known it falls back to the old end zoom (14.3). Code: `zoomToFitRadius` + `searchRadiusM` in `Map.jsx`.
- Scientists were hidden behind a "is it inside the visible area" calculation. That gate is removed: every scientist the backend returns is now rendered as a marker at its own longitude / latitude (the map keeps it anchored while zooming and panning).
- `RiderMarker.jsx` stays hidden while its spot is outside the visible map and pops in the moment the zoom-out reaches it (IntersectionObserver; `Map.css` `.rider-marker` / `.rider-marker--in`).
- `useNearbyScientists.js` now logs a console warning if the request fails (it used to swallow errors).

## 6. Round 4
- No coverage -> waitlist is automatic (backend, done at the moment no coverage is detected). The screen no longer has a "Join the waitlist" button: it says what is missing and that the person is on the waitlist. The `POST /testrequest/:id/waitlist` route and its API call were removed.
- "Add test" keeps the search running (map zoom, scientists, count and countdown continue). Closing the sheet (tap outside / drag down) returns to the running search. The Add-test sheet's button reads "Update my request"; every other flow keeps "Get Tested".
- OTP boxes: pasting (or one-time-code autofill) now spreads the whole code over the six boxes (`VerifyOtp.jsx`).
- Scientist accept: new `POST /scientist-ops/offers/:id/accept` for the app (scientist from the login token). The existing email accept link now shows a confirm page and accepts on POST, so email scanners cannot accept a job by opening the link. App contract in `docs/SCIENTIST_APP.md`.

## 7. Round 5
- 20 s accept grace (`MATCH_GRACE_MS`, default 20000): `TestRequest.matchingState.graceEndsAt = expiresAt + 20 s`. The patient's countdown still ends at 48 s (`expiresAt`), but a notified scientist can accept, and NoCoverage is decided, only at `graceEndsAt`. Files: `models/TestRequest.js`, `services/matchingCascade.js` (start, accept filter, resume after restart).
- `GET /match-dev/seed?...&email=you@gmail.com` seeds scientists with addresses that land in your inbox (`you+seed+sci-near@gmail.com`).
- A warning is logged when `publicBaseUrl` is missing or localhost (`utils/scientistNotify.js`).
- `docs/EMAIL_ACCEPT_DEV.md`: how to accept from a phone / laptop email now (public tunnel + `publicBaseUrl`).

## 8. Round 6: a permanent address
- `index.js`: listens on `PORT` (set by hosts), skips the mkcert dev certificate when `PORT` is set (the host provides HTTPS), locks `/match-dev` behind the optional `MATCH_DEV_KEY` and warns if it is open on a public server.
- New `middlewares/devGuard.js` (the key check), `npm start` script in `lablybackend/package.json`.
- New `docs/DEPLOY.md` (host, env vars, custom domain `api.mylably.com`, test-tool lock).

## 9. Round 7: ngrok in `npm run dev`, count and map in step
ngrok
- Root `package.json`: `npm run dev` now starts BACKEND, FRONTEND and NGROK together (`npm run ngrok` alone also works). New dependency `@ngrok/ngrok` in `lablybackend/package.json`.
- New `lablybackend/scripts/ngrokTunnel.js`: opens the tunnel, HEALTH LISTENER every 15 s through the public path (UP/DOWN + response time in the console, re-opens after 3 failures), status at `http://127.0.0.1:4041/status`.
- New `lablybackend/utils/tunnelServer.js`: 127.0.0.1:3001 HTTP server that ngrok forwards to; exposes only `/booking-email` and `/ngrok-health` (`NGROK_EXPOSE_ALL=true` for everything). Started from `index.js` when `NGROK_AUTHTOKEN` is set; `GET /ngrok-status` added.
- New `lablybackend/utils/publicUrl.js` (`publicBaseUrl` > running tunnel > localhost); `utils/scientistNotify.js` uses it for the accept links. The tunnel state file lives in the OS temp folder so nodemon does not restart the backend.
- `docs/EMAIL_ACCEPT_DEV.md` rewritten for ngrok.
(The "camera follows notified scientists" experiment from this round was reverted in round 8.)

## 10. Round 8
- Map: back to the previous behaviour (slow linear zoom-out to the matching distance, ALL in-range scientists on the map). New rule: the zoom-out STOPS once the farthest scientist is in view (same zoom speed as before, shorter distance). `Map.jsx`, `middlewares/Testrequest.js`, `useNearbyScientists.js`.
- Time for scientists: `MATCH_OFFER_MIN_SECONDS` (default 45): the search stays open until the LAST-stage scientists have had at least that long after their offer (job end = later of 48 s + grace and last stage start + 45 s). The patient's timer still counts 48 s, then shows "Waiting for a reply". `services/matchingCascade.js`, `RequestStatusCard.jsx`.
- Speed: patient->scientist and patient->hub Google calls run together; offers go out while the job update is written (withdrawn if the job was taken in that instant); all offer emails of a stage go out in ONE Resend batch request (`utils/scientistNotify.js`).
- "Nobody accepted" is not "no coverage": if offers were sent but nobody accepted, the result is `noCoverage.reason = "no_acceptance"`, no waitlist, and the screen says to try again in a few minutes with a Try again button. If nobody could even be notified, it is still a waitlist case.
- Found card keeps the previous sample ID / reg no (`LABLY001NG` / `202601`) as placeholders; real `job.sampleId` / `job.regNo` are used as soon as the backend provides them (`useLiveRequest.js`).

## 11. Round 9
- "Try again later" instead of the waitlist whenever scientists exist: nobody accepted, OR scientists are online in range but busy / could not be notified. The waitlist is now ONLY for a missing hub or nobody online in range. The screen also treats an unknown reason as "try again" (never the waitlist text). `services/matchingCascade.js`, `NoScientistFoundCard.jsx`.
- An offer now ALWAYS stays open `MATCH_OFFER_MIN_SECONDS` (45 s) from the moment it is SENT: each notification pushes the closing time later if needed and re-arms the closing timer.

## 12. Round 10: no-coverage cases + reply wait
- `MATCH_REPLY_WAIT_SECONDS` (lablybackend/.env, default 30): once the patient's 48 s countdown ends and the app says "Waiting for a reply", scientists who were notified can still accept for this many more seconds; then the request ends. It replaces `MATCH_GRACE_MS` and `MATCH_OFFER_MIN_SECONDS` (removed). Restart the backend after changing it.
- Bug fixed: when the search timer ran out, `endNoCoverage` filled in `reason` before checking it, so the "offers sent, nobody accepted" branch never ran and those requests landed on the waitlist. Now: offers sent -> `no_acceptance` (try again, no waitlist).
- No scientist passes the matching rules (idle scientists nearby but all too far by road / too slow) and no offer could be sent -> `no_scientist` coverage (waitlist). Routing provider down (unverified) -> try again.
- `NoScientistFoundCard.jsx`: one variant per `coverage.reason` (`no_scientist`, `no_hub`, `no_hub_and_scientist` = waitlist; `no_acceptance` = encouraging message + "Try again" that unlocks after `TRY_AGAIN_DELAY_S` = 10 s). Unknown reasons fall back to "try again".

## 13. Round 11: in-app chat + in-app audio calls (patient <-> matched scientist)
Plan: after a job is `Matched`, only that patient and that scientist can message and call each other, in the app only (no phone numbers are exposed). Calls use LiveKit (hosted WebRTC); the backend owns the call state.

### 13.1 Phase 1: authenticated sockets (security fix)
- `services/realtime.js`: every socket must present a valid Supabase access token (`auth.token`), else `unauthorized`. The SERVER decides the rooms: `user:<id>` always, `scientist:<id>` when the user is a `ScientistOps` record (by `supabaseUserId`), `job:<id>` only on request and only for that job's patient or its matched scientist. `userId` / `scientistId` sent by the client in `join` are ignored. `join` now answers with an ack `{ ok }` / `{ ok:false, error }`.
- BEHAVIOUR CHANGE: unauthenticated sockets are rejected. The `/match-dev` console has no login, so it now connects with `auth: { dev: true, devKey }`, accepted only when `NODE_ENV !== "production"` (and `MATCH_DEV_KEY` matches when it is set). `routes/matchConsole.html` updated for this.
- `Frontend-main/src/hooks/useJobRealtime.js`: sends the Supabase token on every (re)connect, refreshes the session once on `unauthorized`; the 3 s poll stays as the fallback.
- `docs/SCIENTIST_APP.md`: the scientist app must now connect with a token.
- Known limit: a connected socket stays connected after its token expires, until it reconnects.

### 13.2 Chat (Phase 2)
New: `models/Conversation.js` (one per job, created lazily when the job is Matched), `models/Message.js` (2000 chars, `clientId` de-dupes retries, optional TTL via `MESSAGE_RETENTION_DAYS`), `routes/conversations.js` (mounted at `/conversations`):
- `GET /:jobId` (conversation + unread), `GET /:jobId/messages?before=&limit=`, `POST /:jobId/messages {text, clientId}`, `POST /:jobId/read`.
- Rules: participants only; sending allowed only while the job is `Matched` / `Approved` (read-only after `Canceled` etc.); 20 messages / 10 s / user.
- Socket events: `message:new`, `message:read` (to the `user:` rooms), `typing` (inside a joined job room).

### 13.3 Calls (Phase 3)
New: `models/Call.js`, `routes/calls.js` (`/calls`), `services/{access,livekit,callState,callSweeper,pushHook}.js`.
- Who can call: the patient or the matched scientist, both directions, only while the job is `Matched` / `Approved`. One live call per person.
- States (server-owned, every change is one atomic update): `RINGING -> ACCEPTED -> ENDED`, or `DECLINED` / `CANCELLED` / `MISSED` / `FAILED`. Stored: who ended it, reason, duration.
- Stale-notification protection: unique `callId`; answering goes through `POST /calls/:id/accept`, which fails (409 + current status) if the call was cancelled, expired or answered elsewhere; other devices of the callee get `call:update` and dismiss; the client also polls while ringing and resyncs on reconnect / tab focus / reload.
- Endpoints: `POST /calls/job/:jobId/start`, `/:id/accept`, `/:id/decline`, `/:id/cancel`, `/:id/end`, `/:id/token`, `GET /:id`, `GET /active/me`, `GET /job/:jobId/history` (includes missed calls).
- Socket events: `call:incoming` (to the callee), `call:update` (to both).
- LiveKit: per-call room `call_<id>`, 4 h participant token (identity = Supabase user id). Ending a call deletes the room so both sides drop together. Only an explicit hang-up ends a call; a lost connection rejoins.
- `services/callSweeper.js` (started from `index.js`): every 5 s unanswered calls become `MISSED` (`CALL_RING_SECONDS`, default 40); every 30 s a call whose room stayed empty about 90 s ends as `abandoned`, and calls over `CALL_MAX_MINUTES` (180) end as `timeout`. No per-call timers, so a restart loses nothing.
- `services/pushHook.js`: no-op hook for FCM / PushKit / web push later (generic text only).
- `routes/commsDev.js`: dev-only `POST /comms-dev/link-me/:scientistId` (links a 2nd login to a seeded scientist for testing).
- `index.js`: mounts `/conversations`, `/calls`, `/comms-dev` (non-production, behind `devGuard`); starts the sweeper; optional Redis adapter when `REDIS_URL` is set (`npm i @socket.io/redis-adapter redis`).

### 13.4 Frontend (Phase 4)
New `Frontend-main/src/comms/`: `socket.js` (one shared authenticated socket), `CommsProvider.jsx` (call engine: LiveKit room with echo cancellation / noise suppression / auto gain, Opus speech preset with DTX + RED, auto-reconnect, wake lock, ringtone + vibration, mic permission checked BEFORE answering), `CallOverlay.jsx` (incoming / ringing / in-call screens, mute, timer, "reconnecting", tap-to-enable-audio), `ChatPanel.jsx`, `commsContext.js`, `useCallStats.js`, `comms.css`; `api/commsApi.js`.
- `App.jsx`: `<MapLayout />` is wrapped in `<CommsProvider>` (inside the login guard); dev route `/call-test`.
- `LocationSearch.jsx`: "Contact Scientist" now starts a call, "In-app message" opens the chat (these were console.log placeholders).

### 13.5 Audio test page (Phase 5)
`/call-test?job=<jobId>` (dev builds only): live round-trip time, jitter, packet loss, incoming bitrate, mic and voice levels, colour-coded against targets (round trip < 150 ms, jitter < 30 ms, loss < 2 %), the job's call log, and a Chat button.

### 13.6 Setup
- Dependencies: `livekit-server-sdk` (backend), `livekit-client` (frontend). Run `npm run install:all` (this also refreshes the lock files).
- `.env` (backend): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` (placeholders added at the bottom, empty: calls answer 503 `calls_not_configured` until filled). Optional: `CALL_RING_SECONDS`, `CALL_MAX_MINUTES`, `MESSAGE_RETENTION_DAYS`, `REDIS_URL`.
- Test steps: `docs/COMMS.md`.

### 13.7 Not included (needs accounts / native work)
Ringing when the app is closed or the phone is locked (PWA web push, or Capacitor + PushKit/CallKit + FCM; plug into `services/pushHook.js`). No earpiece / speaker switch (browsers do not allow it). Chat shows a "New message" toast, not a badge. No recording, no video.

### 13.8 Easier testing (follow-up)
- `routes/commsDev.js`: new `POST /comms-dev/quick-test { scientistEmail }` creates a Matched test job for the logged-in account (patient) and links the second account as its scientist. Dev only, needs a normal login, not mounted in production. `/comms-dev` is no longer behind `devGuard` (so the frontend can call it).
- `pages/CallTest.jsx`: "Step 1: make a test job" panel (type the second account's email, get a link to open on the other device). `docs/COMMS.md` rewritten as a 6-step test.

### 13.9 Fixes from the first two-device test (Mac patient, iPhone scientist)
Observed: Mac -> phone did not ring; phone -> Mac rang but the call could not stay up; chat did not make patient vs scientist clear.
- Sockets (`comms/socket.js`, `hooks/useJobRealtime.js`): transport order is now `polling` first, then upgrade to websocket. iPhone Safari often refuses secure websockets to a locally-trusted dev certificate, so the phone never received realtime events (the old matching screen hid this because it also polls every 3 s).
- `comms/CommsProvider.jsx` (rewritten):
  - Incoming calls are also found by polling: every 3 s while the socket is down, every 20 s when it is up, plus every 4 s while ringing. A dead socket can no longer hide a call.
  - The microphone is opened at the moment of the tap (Call / Answer / Rejoin) and reused. Phones refuse to open it later without a tap, which could end the call right after answering. If the mic cannot be published, the call now stays up (listen-only) with a notice; tapping the mic button retries.
  - Joining the audio room is guarded so a socket event and a poll cannot join twice (duplicate identity kicks).
  - Mute uses the published mic track. Added an in-memory debug log and socket status (connected / transport).
- `comms/ChatPanel.jsx` + `comms.css`: each message shows who sent it ("You (Patient)" / "Scientist . name" / "Patient"); bubbles are coloured by ROLE (patient = indigo, scientist = teal) on both devices, side shows who sent it; header says "You are the patient/scientist"; falls back to polling for new messages when the socket is down.
- `pages/CallTest.jsx`: shows your role for the job, realtime status, and a "Copy log" debug log.
- Config note (not changed): `Frontend-main/.env` has `VITE_apiUrl`, but the code reads `VITE_API_URL`, so that line is ignored (the fallback `<same host>:3000` is what works on the LAN). Through ngrok the backend needs its own tunnel and `VITE_API_URL` set to it.

### 13.10 Switchable call providers (LiveKit, Daily, Agora, Vonage) + quality comparison
Goal: compare audio quality across four providers on the same job. The caller picks the provider per call; the other side follows it.
- Backend: `services/providers/{livekit,daily,agora,vonage,index}.js`. Common interface: `configured()`, `prepare(call)` (create room/session), `join(call, who)` (what one client needs to connect), `end(call)`. Daily uses its REST API (no SDK); Agora uses `agora-token` (no token when `AGORA_APP_CERTIFICATE` is empty); Vonage uses `@vonage/server-sdk`, `@vonage/auth`, `@vonage/video` (routed session + JWT client token). Agora/Vonage are loaded lazily, so a missing package never stops the server.
- `models/Call.js`: `provider`, `providerData` (e.g. Daily room url, Vonage session id), `quality` (per-side stats and 1-5 ratings).
- `routes/calls.js` (rewritten): `GET /calls/providers`; `start` takes `{ provider }` and answers `provider_not_configured` / `provider_error`; `accept` and `token` now return `{ call, join }` (was `url` + `token`); new `POST /calls/:id/quality { summary, rating }`; history includes `quality`. `callState.js` closes the room through the provider; the abandoned-room sweeper still only covers LiveKit.
- Frontend: `comms/providers/{livekit,daily,agora,vonage}.js` (same interface: `connect`, `setMuted`, `setMic`, `hasMic`, `remoteCount`, `startAudio`, `leave`), loaded on demand. `CommsProvider.jsx` now drives any adapter. The mic is opened once on the tap (same constraints for all providers) and handed to the chosen SDK.
- `comms/pcTap.js` (imported first in `main.jsx`): records every WebRTC connection the browser opens and samples standard stats once a second, so all four providers are measured identically: round trip to server, jitter, packet loss, bitrate, concealed audio %, levels, plus an estimated MOS. Each device saves a per-call summary automatically. `useCallStats.js` removed.
- `/call-test`: provider chips (disabled when no keys), live numbers, 1-5 "how did it sound" rating, per-provider average table, per-call log with both sides' numbers.
- Dependencies: backend `agora-token`, `@vonage/server-sdk`, `@vonage/auth`, `@vonage/video`; frontend `@daily-co/daily-js`, `agora-rtc-sdk-ng`, `@vonage/client-sdk-video`. `.env` placeholders: `DAILY_API_KEY`, `AGORA_APP_ID`, `AGORA_APP_CERTIFICATE`, `VONAGE_APPLICATION_ID`, `VONAGE_PRIVATE_KEY_PATH`, optional `CALL_PROVIDER` (default).
- NOT verified (no network here): the Daily, Agora and Vonage adapters and server calls were written from their current docs but never run; LiveKit remains the most exercised. If a provider's SDK runs its WebRTC in an iframe or worker, `pcTap` cannot see it and that provider's live numbers will show "-" (calls still work). Default audio settings differ per provider (bitrate, codec).

### 13.11 Daily fixes, Vonage removed
- Vonage dropped (decision): removed `services/providers/vonage.js`, `comms/providers/vonage.js`, its npm packages and `.env` placeholders. Providers are now LiveKit, Daily, Agora.
- Daily "connecting then fail" (first report): `comms/providers/daily.js` rewritten. Errors are now readable in the debug log (Daily throws plain objects, which showed as "[object Object]"; `CommsProvider` `errStr` fixed for all providers). If Daily refuses the shared mic track it retries once letting Daily open its own mic and logs why. Added a 25 s connect timeout for every provider (a hung connect now fails cleanly instead of sitting on "Connecting"). `pcTap.js` now wraps `RTCPeerConnection` with a real subclass (safer for SDKs that subclass it). Root cause of the Daily failure is NOT confirmed: after retesting, copy the debug log from `/call-test` and look for `daily:` lines.

### 13.12 Calls and chat for scientists who accept from the email link
Question: can the email-accept route also be used to make and receive calls? Yes.
- `utils/jobSession.js`: signed 12 h "job session" token (prefix `lsj.`, same secret `jwtkey` as the accept token). `services/actor.js` `resolveActor(token)`: Supabase login OR job session. A scientist without a Supabase account is addressed as `sci:<ScientistOps id>`; with one, the link resolves to that same id.
- `middlewares/verifyActor.js` now guards `/conversations` and `/calls`; `services/realtime.js` authenticates sockets through `resolveActor`; `services/access.js` recognises the `sci:<id>` identity as the scientist (and addresses them by it).
- `routes/scientistEmailAccept.js`: the confirmation page (and the accept link when reopened by the scientist who already accepted) has a "Call or message the patient" button to the frontend. Base URL: `FRONTEND_URL`, or in dev this host on port 5173.
- Frontend: public page `pages/ScientistJob.jsx` at `/scientist-job` (call, message, provider choice, rings for incoming calls). `api/apiClient.js` and `comms/socket.js` send the link's token (kept in sessionStorage for that tab only) instead of an app login.
- Security note: the token is in the link (like the accept link already is). It only works for jobs the scientist is matched to and expires after 12 hours.

### 13.13 Free-tier guard and provider priority
- Daily needs a payment method (confirmed by you): `services/providers/daily.js` now has a `TODO(REMINDER)` and stays OFF until `DAILY_PAYMENT_ADDED=true` is set in `.env` (the test page chip shows the reminder). Add the payment method, then flip the flag.
- Priority for calls that do not name a provider: LiveKit, Agora, Daily (`PRIORITY` in `services/providers/index.js`; `CALL_PROVIDER` can pin one).
- Budgets: `LIVEKIT_BUDGET_MINUTES=5000`, `AGORA_BUDGET_MINUTES=10000` (participant-minutes per month, from the providers' published free plans at the time of writing; verify in your dashboards). `GET /calls/providers` now returns `usedMinutes`, `budgetMinutes`, `overBudget` (estimated from ENDED calls: 2 x duration); the default skips a provider within 5% of its budget. `providerList()` / `defaultProvider()` are now async.
- Saving minutes: `/call-test` auto-ends test calls after 60 s (selectable); the call engine ends a call 45 s after the other side leaves the audio and does not return (`onRemoteLeft` in all three adapters); `CALL_MAX_MINUTES` default 60 (set 30 in `.env`); nobody joins a provider before the callee answers.

### 13.14 Alerts when the app is closed (Web Push) + one trusted address for phone testing
Biggest remaining gap: a closed or locked phone did not ring. Native full-screen ringing (CallKit etc.) is left for later; this is the web-push step.
- One trusted address (needed: phones refuse service workers / alerts on a self-signed `172.x.x.x` address): `Frontend-main/vite.config.js` now proxies `/api` (prefix stripped), `/socket.io` (websocket) and `/booking-email` to the backend and drops the Origin header, `allowedHosts: true`, serves plain http when `NGROK_TARGET=frontend`. `lablybackend/scripts/ngrokTunnel.js` can tunnel the Vite server (`NGROK_TARGET=frontend`; health check via `/api/ngrok-status`). `Frontend-main/.env`: `VITE_API_URL=/api`; `comms/socket.js` + `hooks/useJobRealtime.js` connect to the page origin when the API base is `/api`. `/api/match-dev` is blocked through the proxy. The accept-email "Call or message" link uses the tunnel address in this mode.
  Side effect worth knowing: the browser no longer talks to port 3000 directly, which should also remove the phone websocket problems.
- Backend: `models/PushSubscription.js`, `services/push.js` (web-push, TTL, topic, drops dead devices), `routes/push.js` (`/push/public-key`, `subscribe`, `unsubscribe`, `test` with optional delay), `services/pushHook.js` filled in (incoming call: urgent, TTL = ring time; call cancelled/missed: replaces the ring with "Missed call"; new message). `callState.broadcastCall` sends the missed-call replacement; `routes/calls.js` passes the ring time. `.env`: VAPID keys generated (replace `VAPID_SUBJECT` with a real email). Dependency: `web-push`.
- Frontend: installable app (`public/manifest.webmanifest`, placeholder icons, `index.html` tags), `public/sw.js` (shows generic alerts, no caching; tap opens/focuses the app, which re-checks the call with the server, so an old alert cannot connect a dead call), `comms/push.js`, `comms/EnableAlerts.jsx` (floating "Turn on call alerts" button, also on the scientist link page), alerts panel with "Send test in 10 s" on `/call-test`.
- Not done yet: suppress alerts while the app is open and visible (on iPhone every push must show something, so it is left on); Decline button inside the notification; native full-screen ringing. Steps and troubleshooting: `docs/PUSH_DEV.md`.

### 13.15 Fast phone mode and the black notice
- `npm run phone` (root): `vite build`, then backend + `vite preview` (same proxy, port 5173) + ngrok. Reason: through a tunnel the dev server needs hundreds of round trips, so phones loaded slowly. `vite.config.js` shares one `proxy` object between `server` and `preview`, and sends the dev hot-reload socket over wss/443 in tunnel mode.
- The black pill at the top is the notice toast (`lc-toast`: "Call ended", "Missed call", "Call declined", mic and connection problems). It is now white with a border, and it no longer appears after YOUR OWN hang-up (only when the other side ends the call or something goes wrong).

### 13.16 Blank `/call-test` through the tunnel
- Cause: `/call-test` was registered only when `import.meta.env.DEV` is true, but `npm run phone` serves a PRODUCTION build, so the route did not exist and the router rendered nothing. New `Frontend-main/src/devTools.js` (`DEV_TOOLS` = dev server OR `VITE_DEV_TOOLS=true`); `.env` now has `VITE_DEV_TOOLS=true`. Remove it for a real production build.
- Safety nets: `comms/ErrorBoundary.jsx` around the app (a crash shows the error text and a Reload button), and a `*` route that shows "Page not found" instead of nothing.

### 13.17 Alerts that fail silently: diagnostics
Report: on the iPhone the test alert and real call alerts never arrived. Cause not known yet (candidates: not subscribed inside the Home Screen app, the `web-push` package missing after the disk-space install failure, Apple refusing the VAPID subject, iOS notification/Focus settings), so failures are now visible.
- `services/push.js`: `sendToUserDetailed` returns a result per device (host, accepted / refused with status and reason), remembers the last send per user, `pushHealth()` (keys, package installed, placeholder subject). `routes/push.js`: new `GET /push/status`; `POST /push/test` with no delay returns the results.
- Frontend: `comms/AlertsPanel.jsx` on `/call-test` (replaces the small alerts block): phone checks, server checks, last send, a plain-language "Next step", Turn on alerts / Local test / Send now / Send in 10 s / Refresh. `comms/push.js`: `pushDiagnostics`, `showLocalTest`, `getPushStatus`.

### 13.18 Push never sent: invalid VAPID subject
- Backend log: `push: Vapid subject is not a valid URL.` The `.env` value was a plain email; it must be `mailto:<email>`. `services/push.js` now adds `mailto:` to a plain email, and the error hint only mentions `npm install` when the package really is missing.

### 13.19 First iPhone results and fixes
- Result: "Send in 10 s" arrived with the app fully closed (Apple accepted it). Push works end-to-end.
- `Can't find variable: Notification` / `reg.showNotification is not a function` / the panel showing "-": those came from opening `/call-test` in Safari, where iPhone has no alerts API. `comms/push.js` now says so plainly and no longer throws in `pushDiagnostics` / `currentSubscription` when `pushManager` is absent.
- No address bar in the Home Screen app: a "Dev tools" button (top right, only when `VITE_DEV_TOOLS=true`) opens `/call-test`; `/call-test` has "Back to the app".
- `'text/html' is not a valid JavaScript MIME type` on `npm run phone`: a stale page asking for script files that no longer exist after a rebuild or a dev <-> phone switch. Fixes: `main.jsx` reloads once on `vite:preloadError`; `vite.config.js` plugin `lably-cache-rules` (preview only) sends `no-cache` for the HTML shell, `sw.js` and the manifest and long caching for hashed `/assets`; `ErrorBoundary` explains it.

### 13.20 Pick the job without typing
- `GET /comms-dev/my-jobs` (dev only, needs a login): your newest matched jobs as patient or scientist. `/call-test` shows them as chips and selects the newest automatically (the Home Screen app has no address bar, so the second device used to need the job id typed in).

## Not run
No dependencies are installed here and there is no network, so the app was not started: backend files were syntax-checked and the frontend files bracket-checked. Please run `npm install` in both folders, then test.

Round 11 (chat + calls): backend files were syntax-checked; React files were only bracket-checked and NOT compiled, and nothing was run against LiveKit, MongoDB or Supabase. Run `npm run install:all`, fill in the LiveKit keys, and follow `docs/COMMS.md`.

## 13.21 Declined screen, real ringtone, closed-app alert diagnostics (UNTESTED)
- CommsProvider: caller now sees a full "Declined" / "No answer" screen for 3.5 s (callee sees "Missed call" if the caller hangs up while ringing). Tap the grey button to close early.
- CommsProvider: in-app ringtone is now a looping ring sound (built in memory) plus vibration. The first tap anywhere in the app unlocks sound and vibration (browser rule). iPhone web apps cannot vibrate at all (Apple); Android can.
- Closed-app alert: the server now WAITS for the push result and returns it; the caller's debug log shows "alert to the other phone: N device(s), N accepted (apple accepted)". Server console prints the same line.
- sw.js: push handler tells any open window to re-check for the call; tapping the alert also does. The app re-checks at 0.8/2/4/7/11 s after opening, on focus and on pageshow (a cold start from a notification used to wait up to 20 s).
- Files: lablybackend/routes/calls.js, services/pushHook.js, Frontend-main/public/sw.js, src/comms/CommsProvider.jsx, CallOverlay.jsx, comms.css

## 13.22 iPhone-style call screen, no double ring, repeat alerts while ringing (UNTESTED)
- sw.js: alert is silent when the app is on screen (the app rings itself). Server re-sends the alert every 5 s while the call is still ringing (services/pushHook.js startRingPushes).
- Ringtone: soft marimba-style ring; put your own file at Frontend-main/public/ringtone.mp3 to override. Web apps cannot use the phone's own ringtone.
- Incoming screen restyled like the iPhone call screen (Decline / Accept with labels). Fixed the `variable::root` CSS typo from the build warning.

## 13.23 Apple push fix
- Apple refused every call alert with 400 BadWebPushTopic. The push "topic" header is no longer sent to Apple devices (services/push.js); Google/others unchanged. Also replaced the deprecated mongoose `new: true` with `returnDocument: "after"`.

## 13.24 Native app (Capacitor) for the real phone-call screen (UNTESTED)
- Backend: models/NativeDevice.js, routes/native.js (/native/register|unregister|health), services/nativePush.js (APNs VoIP over http2 + FCM via firebase-admin), pushHook sends native + web alerts. New dependency: firebase-admin.
- Frontend: Capacitor config + deps, src/comms/native.js, CommsProvider answers/declines through the system call screen and takes it down when the call ends. In the native app the in-app ringer stays silent.
- scripts/native-setup.sh and docs/NATIVE.md (accounts, keys, Xcode steps, tests, limits).

## 13.25 Accept / Decline buttons on the call notification (UNTESTED)
- Android Chrome shows Decline / Accept on the call alert. iPhone web apps do NOT support notification buttons (Apple): there a tap opens the incoming-call screen as before.
- Decline: sw.js posts to the new unauthenticated route /call-action/decline with a signed per-call token carried in the push (routes/callAction.js, CALL_ACTION_SECRET or VAPID_PRIVATE_KEY signs it). Caller's open screen shows Declined at once; a closed caller app gets a "call declined" alert.
- Accept: opens the app with #lably-accept; CommsProvider answers by itself when the ringing call loads (mic permission still asked by the phone).

## 13.26 Call-like web push
- Ring alert is repeated every 3 s while ringing (was 5 s); the missed-call / declined alerts now re-alert (renotify + vibration) and replace the ringing alert at once.

## 13.27 Spaced ring alerts
- Re-alerts now go at 8, 18 and 30 s after the first (CALL_REPEAT_SECONDS in .env to change), not every 3 s: Apple can throttle (HTTP 429) or drop rapid pushes. Each re-alert re-checks that the call is still ringing. The "Missed call" alert comes from the database-backed call sweeper, so a server restart does not lose it.

## 13.28 Declarative Web Push + badge demo (UNTESTED)
- /call-test > "Alerts" panel: buttons for a declarative push (iOS shows it itself), declarative + badge, clear badge, and the service-worker badge (Badging API). Route POST /push/test-declarative. sw.js ignores declarative payloads the phone handles itself and shows them from the payload on devices that do not support it.
- Badge format: app_badge at the TOP level of the payload (WebKit bug reports show app_badge inside "notification" as a string crashed Safari on macOS). If the badge button misbehaves on your iPhone, use the service-worker badge buttons.

## 13.29 Context pushes, badge, relaunch fix, logo (UNTESTED)
- Push events with context in services/notifyEvents.js: welcome (first time alerts are turned on), matched_patient ("<scientist> accepted your request"), job_offer (scientists: "New LABLY request near you", no address), message (title = sender, body = the message, max 120 chars). Hooks: routes/push.js, services/matchingCascade.js, routes/conversations.js. Add a moment = add an entry + one notifyEvent() call.
- Declarative Web Push: devices report support at subscribe; only `welcome` is sent declaratively (no badge needed); everything else uses the service worker so the badge works. DECLARATIVE_PUSH=off turns it off.
- Badge = number of alerts still on screen (sw.js syncBadge); opening the app clears the badge and the alerts.
- Tap on a patient alert opens /home (was /location-search).
- Relaunch: manifest start_url=/home; landing page redirects signed-in Home Screen users to /home; /location-search with no state from /home redirects to /home. NOT fixed: an in-progress request is not restored after iOS reloads the app (needs a "my active request" load on /home).
- Icons from src/assets/svg/logo.svg (app icon, Apple icon, favicon, white notification badge). Delete and re-add the Home Screen icon to see it. theme colour = logo purple.

## 13.30 Changes after testing
- Login page restored exactly as before (passkey button, Face ID card and notes removed).
- Welcome push only for NEW accounts (made in the last 7 days) the first time they turn alerts on; button now says "Turn on alerts".
- Dev console / seed: http://localhost:5173/match-dev/console on the computer running `npm run phone` (blocked through ngrok). Direct: https://localhost:3000/match-dev/console

## 13.31 Ringer fix, alert wording, per-message alerts
- Ringing on revisit / overlapping tones: the ringer was rebuilt on EVERY render (several rings stacked, each with its own sound unlock). Now one instance on Web Audio; it only plays while LABLY is on screen, alerts on screen are closed when the app opens, and the ring starts after that. A call that already expired is ignored.
- Alerts while the app is on screen are shown silently and taken down again after 1.5 s.
- Wording: "Incoming call from <first name>" / "Open LABLY to answer."; "Missed call from <first name>" / "You missed a call. Open LABLY to return the call." Falls back to "Incoming LABLY call" / "Missed LABLY call" when the name is unknown. Patient first name now comes from the signup record (access.js).
- Assigned alerts: patient "Your scientist has been assigned!", scientist "New patient assignment". Payment sentences only when PAYMENT_REQUIRED=true (LABLY has no payment step yet).
- Every chat message is its own alert (unique tag), not merged into the previous one.
- Removed my global overscroll CSS rule while chasing the browser scroll problem (not confirmed as the cause).


## 7. Merge with the lead frontend (see CHANGES_VS_LEAD.md)
Lead = lably-main-newest_ttake_persistent-map-updated3. Three-way merge on its last commit; lead backend had nothing new. Added: setup screens, booking timeline, new found-card layout, route-mode rider. Kept: real chat/calls/push. New: iPhone 5-step help card, denial counter (2+ goes straight to the reset steps) with POST /location-issues, "Myself" profile check retry.


## 8. Skipped backend work added
Booking timeline (/booking-progress, progressView), unread dot hook, chat attachments + signed file links. See lablybackend/docs/BOOKING_PROGRESS_AND_ATTACHMENTS.md.


## 9. Lead TODO(backend) points connected
Chat (text/photo/PDF/Word/voice), calls, presence, scientist photoUrl, ETA countdown. See CHANGES_VS_LEAD.md. Test checklist: TEST_LOG.md.


## 10. Real sample ID / registration number / scientist address / photo upload, tube = checkout, speaker
See CHANGES_VS_LEAD.md ("Placeholders replaced with real data") and TEST_LOG.md.


## 11. Payment wording, console photos, map route, live position, receipts, incoming call page, scientist page, push targets, speed
See CHANGES_VS_LEAD.md "Latest round" and TEST_LOG.md section 14.


## 12. After the iPhone tests
Payment default on, payment push wording, centred map fit + trimmed glowing line, call alert opens LABLY call page, resume running booking, Sent/Delivered/Seen words, set-up gate every browser visit. See TEST_LOG.md section 15.


## 13. After the Safari tests
Receipts fix, audio bar voice notes, audio diagnosis + console section 8, payment alert banner, Safari card + map refit. See TEST_LOG.md section 16.


## 14. After the location / call tests
Reset card only after Don\x27t Allow twice, original card otherwise; console idle toggles; voice bar polish; sharper call diagnosis. See TEST_LOG.md section 17.


## 15. After comparing with the working zip
Fixed: Home redirect into old bookings, stuck gating, Page-not-found on alerts, Seen refresh, scientist reuse, timeline code/payment slot, DND row, road-snapped scientist + close zoom, faster call connect. See TEST_LOG.md section 18.


## 16. Install fix
Frontend `npm install` failed with ERESOLVE: Capacitor "latest" is now 9, the push-calls plugin needs 8. Capacitor packages pinned to ^8.0.0 and `.npmrc` (legacy-peer-deps) added in Frontend-main.


## 17. After the PWA call test
Seen fix (plain updates), street-level map floor, SOS removed, timeline notice/code layout, voice-note boost, websocket-first, call timing split. See TEST_LOG.md section 19.


## 18. After the back-gesture / call table
Back gesture lock, chat picture blink fix, call diagnosis by direction + playout buffer. See TEST_LOG.md section 20.


## 19. Scrolling fix
The back-gesture lock used overscroll-behavior on html and body (both directions), which stopped normal scrolling for some people. Now only horizontal (overscroll-behavior-x on html).


## 20. Location accuracy, photo speed, adaptive jitter buffer
See TEST_LOG.md section 21.


## 21. Cancel ends calls, assignment zoom, auto-location first jump, call table device label
See TEST_LOG.md section 22.


## 22. Notice the permission changing back
Home watches the browser permission while blocked (denied -> ask clears the cards, allowed carries on). See TEST_LOG.md section 23.


## 23. Network-or-provider measurements
More call statistics + docs/CALL_TEST_SHEET.md. See TEST_LOG.md section 24.


## 24. Speed, web map, call-table rules
Asset caching, early connections, calm web map fit, wrong call rules removed. See TEST_LOG.md section 25.


## 25. Web zoom, picture sharpness, audible-only patched metric, EU endpoint note
See TEST_LOG.md section 26.
