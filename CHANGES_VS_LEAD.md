# Merge: lead (`lably-main-newest_ttake_persistent-map-updated3.rar`) into the comms version

Base used for the three-way merge: the lead's last git commit (`ccad16c`), which both versions grew from.

## Lead backend
Nothing new. It is the older baseline; the comms backend already contains everything in it. Nothing was taken.

## Taken from the lead (frontend)
- Setup screens after login: `SetupGate`, `InstallApp` (+ `BrandIcons`, `platform.js`), `PushPermissionOverlay`
- Booking Timeline: `BookingTimelineCard`, `UseBookingProgress` (only "Test Booked" and "Scientist assigned" are real; the later stages move through a dev-only mock until the backend sends them)
- Found screen: new layout + `RequestExtras` (add test / note / tests list), new `FloatingButtons`, `ScientistAvatar`
- Route mode in `RiderMarker` (`riderRoute.js`), lead icons in `public/icons/` (its maskable icon is used in the manifest)
- Added but NOT used (they run on mock data): `ScientistChatPage`, `ScientistCallPage`, `UseScientistChat`, `UseScientistCall`, `UseVoiceRecorder`

## Kept from the comms version
- Real chat (`comms/ChatPanel`) and calls (`comms/CallOverlay`), real push (`comms/push.js`), `sw.js`, `index.html`, manifest, real matching hooks (`useLiveRequest`, ...)
- `UseSimulatedRiders` and `UseScientistMatch` stay deleted (replaced by real data)

## How conflicts were resolved
- `App.jsx`: `<SetupGate><CommsProvider><MapLayout/></CommsProvider></SetupGate>`
- `LocationSearch.jsx`: real comms kept; the lead's timeline card + progress hook added; Found card gets the lead's props
- `ScientistFoundCard.jsx`: lead layout + the live "distance away" line
- `RiderMarker.jsx` / `Map.jsx`: both the lead's `route` prop and the live distance chip
- `UseSignOut.js`: keeps `replace: true` and also clears the lead's setup keys
- `index.html`: comms version
- `utils/push.js`: the lead's file now calls the real push (`/push/subscribe`) instead of logging

## New changes (not in the lead frontend)
1. **iPhone help card** (`LocationHelpCard.jsx`): installed iPhone app now has 5 steps; new 4th = fully close LABLY, old 4th is the 5th. Buttons: "I've done it, try again" and "Enter my address instead".
2. **Two or more "Don't Allow"** (`Home.jsx`, `getAccuratePosition.js`): the denial count is kept on the device (instant answers from a saved "no" are not counted; a good fix resets it). At 2+, the normal card is skipped and the reset steps show straight away.
3. **Count to the backend**: `utils/reportLocationIssue.js` -> `POST /location-issues`; backend `models/LocationIssue.js`, `routes/locationIssues.js` (mounted in `index.js`); `GET /location-issues/summary` (behind the `MATCH_DEV_KEY` lock if set) gives users ever stuck, stuck now, by platform / installed app.
4. **"Myself" check** (`LocationSearch.jsx`, `BookingWhoCard.jsx`): the profile request used to be made once and any error or a wait over 1.5 s sent people to a blank form. Now a failure is told apart from "no profile saved", it retries (3 tries, 6 s each), the card stays open showing "Checking your details...", and if the server can't be reached it shows an error instead of a blank form.

## Backend work that was skipped earlier (now done)
- **Booking timeline from the server**: `models/TestRequest.js` (`progress`), `services/bookingProgressCore.js` + `bookingProgress.js`, `routes/bookingProgress.js` (`/booking-progress`), `progressView` in `job_update` and `GET /testrequest/:id`, two new push messages (sample code ready, sample reached the hub). Frontend: `useLiveRequest` exposes `progress`, `LocationSearch` feeds it to the timeline, and the dev mock stops as soon as real data arrives.
- **Unread dot**: backend already had the count; added `hooks/useUnreadMessages.js` and passed `hasUnreadMessage` to the Found card.
- **Chat attachments (photo / voice / PDF)**: `models/ChatFile.js`, `Message.attachment`, `POST /conversations/:jobId/attachments`, signed links + Range support in `routes/chatFiles.js`, `utils/chatFileSig.js`. The chat UI (`comms/ChatPanel.jsx`) is still text only, so nothing sends attachments yet.
- Docs: `lablybackend/docs/BOOKING_PROGRESS_AND_ATTACHMENTS.md`. Tests: `lablybackend/tests/bookingProgress.test.mjs` (7 pass).
- Nothing yet calls the scientist-side buttons (`sample_code`, `hub`): the scientist screen needs two buttons that POST to `/booking-progress`.

## Connected from the lead's TODO(backend) points (this round)
- **Chat** (`hooks/UseScientistChat.js`): the lead's chat page now runs on the real chat: history, live messages, unread count, typing, Online/Offline (new `otherOnline` on `GET /conversations/:jobId`), photos / PDF / Word / voice notes (8 MB), retry of failed messages.
- **Calls** (`hooks/UseScientistCall.js`): the lead's call page and "ongoing call" bar run on the real call system. `comms/CallOverlay.jsx` steps aside for outgoing/connected calls while the Found screen is open; incoming calls and "rejoin" keep the full-screen overlay; the iPhone "tap to turn on audio" button stays reachable.
- **Notes and tests**: were already saved to the booking; stale TODO comments removed.
- **Scientist photo**: `photoUrl` on `ScientistOps` -> copied into the booking's `scientistSnapshot` -> Found card and chat. There is no upload screen.
- **Minutes away**: counts down from the ETA measured at assignment (every 30 s).
- **Not connected**: "view result", the real checkout page, a scientist photo upload screen (see TEST_LOG.md section 13).
- Removed: `hooks/useUnreadMessages.js` (the chat hook does it now). `comms/ChatPanel.jsx` stays for the scientist side.
- `VITE_MOCK_BOOKING_PROGRESS=false` added to the frontend `.env`.

## Placeholders replaced with real data (latest round)
- **Sample ID** (`LABLY001NG`) and **registration number** (`202601`): made by the backend (`services/idFormats.js`, `idGenerator.js`, `models/Counter.js`), sample ID per booking, registration number per patient record, kept for good. Formats can be changed in `idFormats.js` or with `SAMPLE_ID_PREFIX` / `SAMPLE_ID_SUFFIX` / `SAMPLE_ID_DIGITS`. The Found card no longer invents values.
- **Scientist address**: the backend turns the scientist's GPS position into a street address when they accept (`services/reverseGeocode.js`: Mapbox, then Google) and stores it in `scientistSnapshot.address`. No placeholder text any more: the line is absent until an address exists. It is the street where the scientist was at that moment, not a home address (sign-up has no address field).
- **Scientist photo**: `POST /scientist-ops/photo` (+ `DELETE`), public `GET /scientist-photos/:id`, `api/scientistApi.js`. No upload screen yet.
- **Test-tube button**: now opens the checkout (placeholder `components/CheckoutCard` with a TODO(checkout)) and its number is how many tests are in the checkout. The timeline opens from the Found card. The checkout is a screen on top of the page, not a route, because LocationSearch keeps the live booking only in its own state: leaving the page would lose the found screen. The TODO explains how to change that.
- **Speaker**: works where the browser can switch the audio output (Chrome/Edge on Android and laptops); hidden on iPhone, where web apps cannot do it.
- Tests: `node --test tests/ids.test.mjs tests/bookingProgress.test.mjs` (11 pass).

## Latest round
- **Payment wording**: card and timeline say the scientist is waiting for payment; `PAYMENT_REQUIRED=true` in `.env`; second push "Payment required" after "assigned"; push "Payment received"; console button "Mark paid".
- **Console** `/match-dev/console` section 7: upload / remove scientist pictures.
- **Map**: route line in the theme colour (#7B2EFF) from Mapbox directions, camera re-fits as the scientist moves (zooms in as they get closer).
- **Live position**: scientist page shares GPS (`POST /booking-progress/:jobId/location`); distance, minutes and "Arriving now" follow the real position.
- **Scientist page**: patient note, tests, sample ID, reg no, payment status, buttons for sample code and hub.
- **Calls**: incoming calls are drawn by the LABLY call page (Answer / Decline) while the Found screen is open and update live; clearer audio (mono 48 kHz capture, LiveKit 48 kbps without DTX, Agora music_standard).
- **Chat**: delivered / seen ticks (`deliveredAt`, `POST /conversations/:id/delivered`), retry for files and voice notes, WhatsApp-style hold-to-record, scientist-side attachments, location strip and cancel with confirmation.
- **Push**: tapping an alert opens the right screen (`/location-search?job=..&open=chat|timeline|checkout`); "Turn on alerts" opens the LABLY notifications screen on every device.
- **Speed**: location now answers from a quick fix first (about 1-2 s); illustrations are preloaded and shown together with their text.
- Not done this round: see the list at the end of this message / TEST_LOG section 13.

## Round after the iPhone tests
- Payment on by default (`PAYMENT_REQUIRED=false` turns it off); assigned push and a separate "Payment required" push both say payment is required for the scientist's journey to begin.
- Map: fits scientist + pin centred above the sheet, line trimmed so it never sits under the markers, moving glow (line-gradient), scientist marker faces the road.
- Incoming-call alerts open the LABLY call page (`/location-search?job=..&open=call`); Home resumes the running booking after a fresh start (`GET /testrequest/mine`).
- Chat: status words (Sent / Delivered / Seen) under your newest message; location rows and cancel link removed from chat and call; both addresses on the Found card.
- Set-up gate: install screen on every browser visit after sign-in, then the lead's "Stay in the loop" notifications screen on every device whenever notifications are not allowed (once per session). The blue "Turn on alerts" button is gone (`comms/EnableAlerts.jsx` now only re-syncs an already-allowed device).

## Round after the Safari tests
- Chat: the Delivered / Seen line is its own element (the "grouped" style was hiding it). Voice notes record the old way again; the voice bubble is a WhatsApp-style audio bar (play, real waveform with moving dot, remaining time, seek).
- Audio diagnosis: `utils/audioMode.js` (`?audio=processed|echo|raw`), richer per-call report (mic Hz, codec, levels, relay, network, mode, verdict in words) saved with each call and shown in `/match-dev/console` section 8; call capture goes back to the plain echo/noise/gain constraints (the extra sample-rate / latency hints are removed); voice-note capture drops the echo canceller and uses 64 kbps.
- Payment alert: no longer taken down 1.5 s after it appears while the app is open, plus an in-app banner for alerts that arrive while LABLY is on screen (`InAppAlert` in App.jsx, SW `alert` message).
- Safari tab: "Stay in the loop" card shows with an Add to Home Screen explanation; the map re-fits when the browser toolbar changes the visible height.

## Round after the location / call tests
- Location: the reset card (with "Enter my address instead") shows ONLY after "Don't Allow" twice; every other blocked case shows the original card again (`LocationHelpCardBasic.jsx`). Detection patience back to 15 s; the quick fix is ignored if older than 60 s.
- Console: per-scientist idle / online toggles and "Make ALL scientists idle = true".
- Voice bar aligned with the play button, gliding + draggable dot.
- Call diagnosis: silence shares (in / out), phone-muted-mic count, all reasons; "low level" only when the level is almost zero (normal turn-taking is not flagged).

## Round after comparing with your working zip (it equals your original, which is why location worked there)
- Location regressions fixed: Home no longer redirects into old "Matched" bookings (only the installed app, only a booking from the last 3 hours that is not finished); the reset card needs the browser to really be refusing (denied / instant "no"), so after a permission reset the normal card returns.
- "Page not found" on tapped alerts: the service worker sent a full address and the router treated it as a path; fixed in `App.jsx` (`PushOpen`). Black payment banner removed.
- "Seen" refreshes while the chat is open; "Myself" error uses the brown toast; a leftover scientist link token can no longer be used by the patient app (`apiClient`).
- Timeline: code only after collection, "Payment required" notice in the same slot; push card gets a Do Not Disturb row.
- Scientists are released when they deliver to the hub; "set idle" clears their held job.
- Map: scientist snapped to the road, tighter zoom when close, no animated sweep after minimising. Calls: microphone and server request in parallel, call engine preloaded, one wake handler instead of three, 32 kbps voice, connect time measured (console column "Connect s").

## Round after the PWA call test
- "Seen" never appeared because the read update used a database pipeline form that this Mongoose version rejected (the app swallowed the error): replaced with two plain updates (`routes/conversations.js`).
- Map: street level is the floor after assignment (centred on the user when the scientist is far), so street names always show.
- SOS emergency removed from the Found card. Timeline: payment notice moved under the Payment step, sample code boxes restored to the original design and shown only after collection.
- Voice notes: +2.4x gain with a compressor/limiter. Sockets: websocket first. Call timing split into "tap to talk" and "join" (console).
- Fixed my own bug: the call-engine preload used a wrong variable name.

## Round after the back-gesture / call table
- Back gesture: in-app history pushes replace the current entry (`utils/lockHistory.js`, called from `main.jsx`) + `overscroll-behavior: none`. The iPhone Safari edge swipe in a TAB cannot be blocked by a web page.
- Chat: the local preview of a sent picture / voice note stays on screen after the upload, and the bubble keeps a stable key (no blink).
- Calls: diagnosis reports the weak DIRECTION (remote jitter / loss of your voice), slow joins, and no longer reads silence as a fault; 150 ms extra jitter buffer on LiveKit incoming audio.
- Fixed in passing: an edit of mine briefly put `lockHistory()` inside `ReactDOM.createRoot` in `main.jsx`; caught and corrected before this build.

## Round after the location / photo / call log
- Location: accept a position within 50 m at once, within 150 m after 3 s (was 100 m / 300 m after 1.5 s).
- Photos: the scientist's chat shows the picture immediately, keeps it on screen after the upload, and images are shrunk to 1600 px JPEG before upload on both sides (`utils/shrinkImage.js`).
- Calls: the incoming-audio jitter buffer rises by itself (150 -> 300 -> 500 ms) when the receiving side reports patched audio.

## Round after the cancel / zoom / auto-location / call log
- Cancelling a booking ends a ringing or running call on it, for both people (server: `endCallsForJob` in `middlewares/Testrequest.js`; app: hangs up / declines at once).
- Assignment zoom: street-level floor is 14.2 and, when clamped, the camera centres between the pin and the scientist so both are in view.
- Automatic location in the installed app: the map could miss its first jump when it had not started yet (the quick fix navigates before the map is ready), leaving the Lagos overview; the jump is now remembered and done once the map is ready (`Map.jsx`, `pendingJumpRef`).
- Call report: device label per row; patching that equals the other person's silence is not flagged.

## Round after "Never -> Ask next time"
- While location is blocked the app asks the browser for the permission itself (`utils/locationEnv.js`, never prompts) every second and when you come back to it. If it was "denied" and becomes "ask", the blocked / reset cards are cleared and the denial count starts again; "allow" carries on to the location screen as before.

## Network or provider? (more call measurements)
- Added to every call report: LiveKit edge region used, packets dropped as too late, jitter-buffer delay, outgoing bitrate, direct vs TURN relay, network type, reconnect count, LiveKit's own connection rating (worst seen), time until the other person was first heard. New diagnosis lines use them. Shown as new columns in `/match-dev/console` section 8.
- `docs/CALL_TEST_SHEET.md`: the test plan (connection test, 4 network scenarios, provider A/B) and how to read a row.

## Speed, web map, call table
- Service worker keeps the built app's `/assets/` files on the device (cache-first, versioned); index.html starts connections to Mapbox and Supabase early.
- Map: after assignment the camera waits 220 ms for the card height / road / positions to settle, resizes the canvas, then moves once.
- Call report: removed the two wrong rules (discarded packets are about 50% with redundant audio; the jitter buffer includes the 150-300 ms we add).

## Web zoom, pictures, call table
- Wide screens: street-level floor 15.4 (phones stay 14.2).
- Pictures are shrunk less: 2400 px, quality 92, only above ~900 KB.
- "Patched %" excludes the silence Chrome fills in (silentConcealedSamples).
- docs/CALL_TEST_SHEET.md: how to keep calls on European LiveKit servers.

## Not tested
The frontend bundles and every import resolves; the backend files parse; the 7 offline tests for the timeline rules and signed links pass. Not run on a phone or against a real database (the new routes and models have not touched MongoDB); ESLint not run.


## TURN relay + low-bitrate audio (calls)
- NEW `lablybackend/services/turn.js`: short-lived TURN credentials (Cloudflare / Metered / coturn / static), sent with the LiveKit join data.
- `lablybackend/services/providers/livekit.js`: join now includes `iceServers` (and `forceRelay` for testing); test page shows the TURN status.
- NEW `lablybackend/scripts/checkTurn.js` (`npm run check:turn`); TURN block added to `lablybackend/.env` (all commented out).
- `Frontend-main/src/comms/providers/livekit.js`: connects with those ICE servers; audio 32 kbps -> 20 kbps, DTX on, RED off.
- `Frontend-main/src/utils/audioMode.js`: microphone opened as mono. `agora.js`: `music_standard` -> `speech_standard`.
- See `docs/COMMS.md`, section "TURN relay and low-bitrate audio".


## TURN health line + web resumes a running booking
- NEW `lablybackend/services/turnProbe.js`; `services/turn.js` gets `checkTurn()`; `index.js` prints `TURN Connected / DOWN / RECOVERED` next to the Google and Mapbox lines (re-checked every `TURN_CHECK_MINUTES`, default 10).
- `Frontend-main/src/pages/Home.jsx`: the "resume a running booking" step (scientist assigned, map shows them straight away) now runs in the web browser too, not only in the installed app.


## Map after a scientist is assigned: web now fits like the installed app
- `Frontend-main/src/components/Map/Map.jsx` (found mode camera): the room left for the white card now adapts to the visible height. In a browser window (address bar, tabs, laptop screens) the old fixed padding (150 on top + card + 70) left 0-20 px of open map, so the camera could not fit your marker, the scientist and the road, and they stayed behind the card. Where there is enough room (the installed app) the numbers are exactly as before.
- After the camera moves, a check measures where your marker (and the scientist, when both are fitted) really is against the card's measured top; if one is behind the card it fits once more using the measured card height.
