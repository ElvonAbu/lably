# LABLY: what to test

Nothing below has been run on a real phone or against a real database yet. Tick each box as you go.
Every box marked [LAPTOP PWA] must also be done on the **installed app on your laptop** (Chrome or Edge: address bar -> Install LABLY), not only in a tab.

## 0. Before you start
- [ ] `npm run install:all`, then restart the backend and frontend (`npm run dev`). New things the backend creates on first start: collections `locationissues`, `chatfiles`.
- [ ] `lablybackend/.env`: `MATCH_DEV_KEY` set (needed for the payment test and `/location-issues/summary`), ngrok lines filled in, `PAYMENT_REQUIRED` left unset for now.
- [ ] **Old copies of the app hold an old service worker.** On every device: delete the installed app icon, open the https ngrok address, hard-refresh (laptop: DevTools -> Application -> Service Workers -> Unregister), then install again.
- [ ] Devices: iPhone installed app, iPhone Safari tab, Android installed app, Android Chrome tab, **laptop installed PWA**, laptop browser tab.
- [ ] Two accounts ready: a patient and a scientist (the scientist can be on the laptop, the patient on the phone).

## 1. App still works after the merge (all devices)
- [ ] Sign up / log in, Home loads, no blank screen, browser console has no red errors.
- [ ] Map shows, nearby scientists show, pick a test, go through the booking steps to "searching".
- [ ] Cancel a search; start again; log out and back in. [LAPTOP PWA]

## 2. Setup screens after login (from the lead)
- [ ] After login: install-the-app screen shows in a browser tab; skipping it works; "later" comes back next login, not every page.
- [ ] iPhone Safari tab: shows the "Add to Home Screen" steps. Installed app: goes straight on.
- [ ] Notification permission screen: Allow -> device is saved (check `PushSubscription` collection in MongoDB, or send a test alert). Deny -> app still opens.
- [ ] Log out and in again: the setup screens show again. [LAPTOP PWA]

## 3. Location, "Don't Allow" (the work from the start of this chat)
- [ ] First visit: normal "Enable Your Location" card; Allow -> goes to the location search with your position.
- [ ] iPhone installed app, tap **Don't Allow once**: help card shows. Tap **Don't Allow twice** (or reload and deny again): the normal card is **skipped** and the reset steps show straight away.
- [ ] iPhone help card has **5 steps**: Settings -> General -> Transfer or Reset iPhone -> Reset -> Reset Location & Privacy -> **fully close LABLY** -> open it and tap Allow.
- [ ] After the reset: "I've done it, try again" works, Allow -> continues, count starts over.
- [ ] "Enter my address instead" opens the location search without GPS.
- [ ] Android installed app and Android Chrome tab: card shows the Android steps (App info -> Permissions -> Location).
- [ ] **[LAPTOP PWA]** and laptop tab: block location (lock icon -> Location -> Block), reload: card shows the desktop steps (lock icon -> Allow); after allowing, the app continues on its own.
- [ ] Backend got the count: `GET /location-issues/summary` (header `x-dev-key` = your `MATCH_DEV_KEY`, see `middlewares/devGuard.js`) shows the device under `usersEverStuck` after 2 denials, and `usersStuckNow` goes down once location works again.
- [ ] Weak GPS (indoors / airplane mode on Wi-Fi only): does NOT show the settings steps, shows "couldn't get a GPS signal".

## 4. "Myself" (PWA bug)
- [ ] Phone installed app, account WITH a saved profile: tap Myself -> "Checking your details..." -> asks to use the saved details (not a blank form).
- [ ] Same on slow network (DevTools -> Network -> Slow 3G on the laptop PWA, or a bad signal on the phone): still waits, still finds the profile.
- [ ] Network off, tap Myself: stays on the card with the "couldn't check your saved details" message; turn network on, tap again -> works.
- [ ] Account with NO profile: after the check, goes to the personal info form.
- [ ] While checking, you can't close the card or tap Someone else by mistake.
- [ ] [LAPTOP PWA] all of the above.

## 5. Booking timeline (needs a scientist accept first)
- [ ] After a scientist accepts: Found card shows the timeline button with a badge; timeline shows Booked + Assigned + Payment (payment is automatic while `PAYMENT_REQUIRED` is unset).
- [ ] Scientist (API for now, there is no button yet) issues the sample code:
  `curl -X POST $API/booking-progress/<jobId>/sample_code -H "Authorization: Bearer <scientist token>"`
  -> patient's timeline updates **without refreshing**, shows the 4-digit code, and a push "Your sample code is ready" arrives (code not shown on the lock screen).
- [ ] `.../hub` -> "Sample reached the hub" push; Hub and Thank you both complete; "view result" stays disabled (known gap).
- [ ] Calling `.../hub` before `.../sample_code` -> 409 `sample_code_first`. Patient token on either -> 403. Calling twice -> same code, no second push.
- [ ] Set `PAYMENT_REQUIRED=true`, restart: payment stays pending, `sample_code` -> 409 `payment_pending`; `POST /booking-progress/<jobId>/payment-confirmed` with the dev key -> payment completes live. Set it back afterwards.
- [ ] Close and reopen the app mid-booking: timeline still correct (it is read from the server).

## 6. Chat (lead chat page on the real backend)
- [ ] Open chat from the Found card; send text both ways; messages appear live on both sides.
- [ ] Unread dot on the message button when the scientist writes while the chat page is closed; opening the chat clears it (and the scientist sees "read").
- [ ] Typing indicator shows while the other person types; header says Online, and Offline after the scientist closes their app (can take a few seconds).
- [ ] Quick replies work.
- [ ] **Photo** from the gallery and from the camera (iPhone HEIC too): shows as an image for both people.
- [ ] **PDF** and **Word (.doc/.docx)**: shows as a file you can open/download. A `.exe` or `.zip`: refused with the "only photos, PDFs..." message. A file over 8 MB: refused.
- [ ] **Voice note**: record, send, play on both sides. Test the **iPhone** (records mp4, must play) and **Chrome/laptop** (webm). Seeking/playing on iPhone needs the Range support: check it plays to the end.
- [ ] Turn network off, send a message -> "Not sent, tap to retry"; network on, tap -> sends once (no duplicate).
- [ ] Close the chat with the X, come back: whole history is still there. Reload the app: history is loaded.
- [ ] After the booking is finished/cancelled: input is disabled ("This chat is closed").
- [ ] Push alert for a new message while the app is in the background; tapping it opens the right screen. [LAPTOP PWA]
- [ ] Attachment links stop working after about 6 hours (they renew every time the chat reloads): old copied link shows "link_expired".

## 7. Calls (lead call page on the real calls)
- [ ] Tap the call button on the Found card: lead call page shows "Calling...", scientist's phone/laptop rings with the full-screen answer overlay.
- [ ] Scientist answers: patient page shows the timer, **both can hear each other**. Mute works (scientist sees you muted / can't hear you).
- [ ] Close the call page with the X: the call continues, the green "ongoing call" bar shows; tap it to return. End call from either side: both screens end.
- [ ] Cancel while ringing (patient). Scientist declines. Scientist doesn't answer (rings out): messages are sensible, no stuck screen.
- [ ] Scientist calls the patient: the **full-screen answer/decline overlay** shows (not the lead page); accepting leads to the call.
- [ ] iPhone: if "Tap to turn on call audio" appears (even with the lead call page open), tapping it gives sound.
- [ ] Microphone blocked: sensible message, app doesn't freeze.
- [ ] Switch Wi-Fi -> mobile data during a call: shows reconnecting, recovers.
- [ ] Speaker button: **iPhone (installed app and Safari): the button must NOT show** (iOS can't be switched by a web page; use the iPhone's own audio-route control). Android Chrome / laptop: it shows; tapping moves the sound to the loudspeaker and back (if your phone lists no separate speaker output, nothing changes). Calls over Agora are not switched.
- [ ] [LAPTOP PWA] call to/from the laptop with the installed app: mic prompt, audio, hang up.

## 8. Found card details
- [ ] Minutes-away counts down about once every 30 seconds after the scientist is assigned.
- [ ] **Sample ID** is real: first booking gets `LABLY001NG`, the next `LABLY002NG` (check `testrequests.sampleId`); two bookings made at the same moment never get the same one. Cancelled bookings use up their number (gaps are normal).
- [ ] **Registration number** is real: a patient's first booking creates e.g. `202601` (`patientdetails.regNo`), the same patient keeps it on every later booking; a new patient gets the next one (`202602`). "Myself" and "Someone else" patients each have their own.
- [ ] Neither shows a made-up value any more: old bookings without them just hide the line.
- [ ] **Scientist address**: after a scientist accepts, the second address line on the Found card is the real street of where they were (needs `MAPBOX_ACCESS_TOKEN`, or the Google "Geocoding API" enabled for your key). If neither works the line is simply absent, never a placeholder. Check `testrequests.scientistSnapshot.address`.
- [ ] **Scientist photo**: upload as the scientist (see section 12), then book again: the photo shows on the card and in the chat; without a photo the placeholder avatar shows. (Photos are copied when the scientist is matched.)
- [ ] Add a test from the status card and the note box: values are saved (reload the app and look in `testrequests`: `notes`, `selectedTests`).
- [ ] Distance chip on the map marker still updates while the scientist travels.

## 9. PWA and push in general
- [ ] Installed app opens full screen on iPhone, Android, laptop; Android home icon is not cropped (new maskable icon).
- [ ] After deploying a new version, the installed app picks it up after closing and reopening twice (service worker update). [LAPTOP PWA]
- [ ] Notification tap opens the app on the right screen (call, chat, booking). [LAPTOP PWA]
- [ ] Offline: open the installed app with no network: opens, shows a sensible message, no crash. [LAPTOP PWA]
- [ ] Open the app from the ngrok address once, tap through the ngrok warning page: the installed app does not show that page again on API calls.

## 10. Backend checks (curl/Postman)
- [ ] `node --test lablybackend/tests/bookingProgress.test.mjs` -> 7 pass (this already passed here).
- [ ] `POST /location-issues` without login -> 401; with login and `{deviceId, count: 2}` -> `stuck: true`; `count: 0` -> resolved.
- [ ] `POST /conversations/:jobId/attachments` as a stranger (not in that booking) -> 403; wrong type -> 415; empty body -> 400; > 8 MB -> 413.
- [ ] `GET /chat-files/<id>` without `exp`/`sig` -> 403; with a changed `sig` -> 403; valid -> file; with `Range: bytes=0-99` -> 206.
- [ ] `GET /testrequest/<id>` and the `job_update` socket event include `progressView`.
- [ ] Restart the backend with `MESSAGE_RETENTION_DAYS=1`: no errors creating the TTL indexes.

## 11. Test-tube button and checkout
- [ ] On the Found screen the test-tube button replaces the back button; tapping it opens the **Checkout** placeholder (not the timeline).
- [ ] The number on the tube = number of tests in the checkout. Booking made from the test list: remove a test with the card's remove button -> the number drops; add one -> it goes up. Booking made from symptoms/check-up: the number is how many tests the booking resolved to.
- [ ] "Proceed to checkout" on the Found card opens the same placeholder; the timeline still opens from the Found card's timeline button (its own badge).
- [ ] Closing the placeholder returns to the Found screen with the booking intact; cancelling the booking closes it.
- [ ] Screen reader / long press label says "Checkout, N tests".

## 12. Scientist photo upload (backend only: no scientist screen yet)
- [ ] `curl -X POST $API/scientist-ops/photo -H "Authorization: Bearer <scientist token>" -H "Content-Type: image/jpeg" --data-binary @photo.jpg` -> `{ photoUrl: "/scientist-photos/<id>" }`; opening `$API/scientist-photos/<id>` shows the picture.
- [ ] A `.gif`/`.pdf` -> 415; over 3 MB -> 413; uploading again replaces the old one (only one stays in `scientistphotos`); `DELETE` removes it.
- [ ] `GET /scientist-ops/me` returns `photoUrl`.

## 14. Latest round (payment wording, map route, receipts, scientist page, quality)
Do each on the phone installed app, a phone browser tab and the **laptop installed PWA**; the scientist side can be a laptop browser.
- [ ] **Payment**: `PAYMENT_REQUIRED=true` is now set in `lablybackend/.env`. After a scientist accepts: push 1 "Your scientist has been assigned!", then ~3 s later push 2 "**Payment required**". The Found card says "Your scientist is waiting for payment" / "Waiting for payment" (not "on the way"); the timeline says "Waiting for your payment".
- [ ] Console `/match-dev/console` -> section 7 -> "Mark newest matched job as PAID": the card switches to the ETA, push "Payment received" arrives, the scientist's page unlocks "issue the code".
- [ ] Tapping the "Payment required" alert opens the **checkout screen**; tapping a **message** alert opens the **chat**; code / hub / assigned alerts open the timeline. Test with the app (a) open on the booking, (b) open on Home, (c) closed. (Closed only restores a booking that is still running; the map pin may be missing there, known limit.)
- [ ] **Console photos**: section 7 of `/match-dev/console`: choose a JPEG/PNG/WebP, Upload; the thumbnail shows; book with that scientist: the picture is on the Found card and in chat/call. Remove works.
- [ ] **Map (found)**: purple route line with white edge joins the scientist and your pin; the camera keeps both in view and zooms in by itself as the scientist gets closer (re-plans about every 25 m); the line follows the road (Mapbox directions) and updates every ~10 s. If Mapbox is unreachable a straight line is drawn.
- [ ] **Live position**: scientist opens their page (`/scientist-job?...`), allows location: it says "shared with the patient". "590 m away" keeps counting down, minutes follow the real position, "Arriving now" only when within ~60 m / about a minute away.
- [ ] **Incoming call in the LABLY call page**: patient on the chat or the call page, scientist calls: the call page appears with Answer / Decline (ringtone plays); Answer works; no backend overlay shows while the Found screen is open. On Home (no booking on screen) the old full-screen overlay still handles it.
- [ ] **Chat**: ticks on your messages: one grey tick sent, two grey delivered (scientist's app connected), two blue seen (scientist opened the chat). Scientist's chat shows "Delivered / Seen" under your last message.
- [ ] **Typing**: when the scientist types in their chat, "typing..." and the dots appear on the patient's chat (needs both on the live socket; look at the "Realtime: connected" line on the scientist page). Tell me if it does not show.
- [ ] **Scientist side shows** your photos, PDF/Word files and voice notes (play button), and can attach a photo/file.
- [ ] **Voice notes**: hold the mic, speak, let go to send; slide left to cancel; a quick tap only shows the hint. Works on iPhone installed app and Android.
- [ ] **Retry**: network off, send a text, a photo and a voice note: all three show "Not sent · tap to retry" and send once the network is back.
- [ ] **Cancel**: Found card, chat and call each have the cancel link; it asks "Cancel this booking?" with the big "No, keep my booking" and the quiet "Yes, cancel".
- [ ] **Locations** "Your location / Scientist location" show at the top of the chat and the call page.
- [ ] **Notes**: write a note on the booking; the scientist's page shows "Note from the patient" plus the tests, sample ID and reg no.
- [ ] **Scientist buttons**: "Sample collected: issue the code" (disabled until paid) and "Delivered to the hub" work; the patient's timeline updates live.
- [ ] **Notifications screen**: on a laptop browser tab and the laptop PWA the "Turn on alerts" button now opens LABLY's own notifications screen (the same as in the phone app), not the browser's bare prompt.
- [ ] **Speed**: location after tapping "Use my location": a position within about 1-2 s when the phone has a recent fix (before: up to 15 s); a fresh outdoor GPS fix within a few seconds. Compare phone PWA vs laptop.
- [ ] **Pictures with text**: open the question cards (test choice, "who is it for", edit health data) and the "oops / no scientist" card: the illustration and the text appear at the same moment, on a cold start and on slow network.
- [ ] **Call clarity**: call with headphones off on the phone PWA and on the laptop PWA; voice is clear, no choppy starts of words, no echo. Tell me which provider (LiveKit / Agora / Daily) you used if it is still poor.

## 15. Round after the iPhone tests
- [ ] **Payment default**: payment is now REQUIRED unless `PAYMENT_REQUIRED=false` is in `.env` (so it works even if your own `.env` has no such line). After a scientist accepts: push 1 says "...Payment is required for their journey to begin."; ~3 s later push 2 "Payment required: Payment is required for your scientist's journey to begin. Open LABLY to pay."; both open the app (push 2 opens the checkout screen). The timeline step "Payment" is NOT ticked and the header says "Waiting for your payment" until you press "Mark paid" in the console.
- [ ] Found card: "Your scientist is waiting for payment" / "Waiting for payment" above the ETA, then "Your scientist is on the way" + minutes after paying.
- [ ] Found card top (next to SOS): **Your current request** + your address, then **Scientist address** + the scientist's address in the same style.
- [ ] Chat has no location rows and no cancel link again; call page the same.
- [ ] Chat status: under your newest message it says **Sent**, then **Delivered** (their app is connected), then **Seen** (they opened the chat). No ticks.
- [ ] **iPhone**: tap an **incoming call** notification: the LABLY call page opens with Answer / Decline (booking restored first). Also tap: a **message** alert (opens the chat), **payment required** (checkout), **assigned / code / hub / paid** (timeline). Test with the app closed and with it open. Tell me which one still opens the wrong screen.
- [ ] **Browser to installed app on iPhone**: the installed app is a separate copy of the site: it does NOT share your browser sign-in, so sign in once there. After signing in, Home carries straight on to the booking that is still running (once per app launch).
- [ ] **Set-up screens** (every device: iPhone installed app, Android installed app, laptop PWA, laptop browser tab, Android browser tab): after signing in, a normal browser tab shows the install / "open the app" screen on every visit; then LABLY's own **"Stay in the loop"** notifications screen shows whenever notifications are not allowed yet (once per session; again after you sign out and in). The blue "Turn on alerts" button no longer exists anywhere. Allow -> the device is subscribed (check a test alert); if you already allowed, nothing shows and the device is re-synced quietly. iPhone Safari tab (not installed): no notifications screen, because iPhone only allows notifications for the installed app.
- [ ] **Map at "assigned"**: the camera centres on the scientist and your pin together in the free area above the sheet (like inDrive), re-fits about every 25 m, zooms in as they near.
- [ ] **Line**: stops short of both markers (no overlap with your pin or the scientist), has a soft purple glow and a lighter band that keeps moving from the scientist towards you; disappears when they are almost there.
- [ ] **Scientist marker** turns to face along the road ahead (or towards your pin when the road is unknown).

## 16. Round after the Safari tests
- [ ] **Safari tab (iPhone)**: after the install screen ("continue in browser"), the **Stay in the loop** card shows once per session. On iPhone Safari it explains Add to Home Screen (iPhone only allows alerts for the installed app) with a "Got it" button. Installed app / Android / laptop: the normal "Allow notifications" card.
- [ ] **Safari tab map**: book, get assigned: the camera frames you and the scientist like in the installed app; scroll the page / let the address bar hide and show: the map re-frames itself within a moment. Tell me if it is still off in Safari.
- [ ] **Delivered / Seen** shows under your newest message in the in-app chat even when you sent several in a row (it was hidden by the grouping style). Sent -> Delivered (scientist connected) -> Seen (they opened the chat).
- [ ] **Voice notes**: record exactly as before (tap the mic, tap Send). Sent/received bubbles are now an audio bar: play button, waveform bars with a moving dot, remaining time under the bars; tap or drag the bars to jump. On both phone and laptop, both directions.
- [ ] **Voice note sound**: record the same sentence on the iPhone installed app and compare with before (the recorder no longer uses the phone's call-style echo canceller and records at 64 kbps).
- [ ] **Payment alert**: with the app OPEN on the booking, a banner "Payment required" appears at the top (tap = checkout) and the phone's own alert stays up (it is no longer taken down); with the app in the background the normal alert shows. **Reinstall the installed app once** so the new service worker is used.
- [ ] **Why does the call sound bad?** Make a call on the iPhone installed app, then open `/match-dev/console` -> section 8 "Call quality". Each side shows: audio mode, microphone Hz, codec, MOS, loss, jitter, RTT, % patched, in/out level and a **Verdict** in words. Then open the app once with `?audio=raw` (then `?audio=echo`) on the iPhone, make another call and compare the rows. Send me the table (or a screenshot) and I'll pin down the cause.

## 17. Round after the location / call tests
- [ ] **Location, ordinary case** (allowed, or one "Don't Allow", or a weak signal): automatic detection runs as before; if it fails you see the ORIGINAL "location is off" card (no reset steps, no address button).
- [ ] **Location, "Don't Allow" twice or more**: only then the "Turn Location Back On" card shows, with the iPhone reset steps (Settings, General, Transfer or Reset iPhone, Reset, Reset Location & Privacy, close LABLY, reopen), the "I've done it" button and **Enter my address instead**.
- [ ] Automatic detection on the iPhone installed app and Safari tab: Home reads your position and opens the location screen by itself within a few seconds (weak signal is given up to 15 s, as it was originally). Tell me if it still does not start and what the screen shows.
- [ ] **Console**: `/match-dev/console` scientists table: each row has "set idle = true / set busy" and "set online / set offline"; the button "Make ALL scientists idle = true" next to Reset. (A scientist who accepted a job is busy until you set them idle again.)
- [ ] **Voice bar**: the bars line up with the play button, the time sits under the bars, the dot glides smoothly while playing and you can drag it.
- [ ] **Call quality table** now has: Silent in/out %, "Phone muted mic" count, and ALL reasons. Make 3 calls on the installed iPhone app (as caller, as callee, and with the browser on a laptop) and send me the rows.

## 18. Round after comparing with your working zip
- [ ] **Location (laptop Chrome, laptop PWA, iPhone installed app, iPhone Safari)**: open Home: the automatic detection runs and opens the location screen WITH its cards; no jump into an old booking. Do it twice (second open in the same session too).
- [ ] After "Don't Allow" twice, then resetting the permission (laptop: lock icon -> Reset permission): the normal "Enable your location" card comes back by itself (no reset steps). The reset steps card only shows while the browser still says "denied" / answers instantly with a refusal.
- [ ] iPhone installed app on first launch with a booking that is running (made in the last 3 hours, not finished): it opens that booking. With an old / finished booking: it opens Home normally.
- [ ] **Tapped alerts**: incoming-call alert, message alert, payment alert, assigned alert: each opens the right screen, never "Page not found". Test with the app open on screen, app minimised, and app closed.
- [ ] The black "payment required" banner is gone (the phone alert is unchanged).
- [ ] **Seen**: scientist opens the chat: your newest message changes from Delivered to **Seen** within a few seconds without leaving the chat.
- [ ] **Myself**: Chrome on the laptop, Safari tab on the phone and the installed app: all find the saved details. If the brown message "We couldn't check your saved details..." appears, open the browser console and type `__lablyProfileError`, then send me what it prints.
- [ ] That message now appears in the brown box (same as when a call ends), not inside the card.
- [ ] **Sample code**: Timeline before payment: the code slot says "Payment required: Pay now so your scientist can start the journey to you."; after payment and before collection: a small line "Your sample code appears here once your sample has been collected."; the 4 boxes only after the scientist taps "Sample collected: issue the code".
- [ ] **Push card** has a moon row: "Switch off Do Not Disturb / Focus so alerts reach you".
- [ ] **Console**: after a booking finishes ("Delivered to the hub") the scientist is idle again by itself, so the same scientist takes the next booking. "set idle = true" also clears the job it was holding.
- [ ] **Map**: the scientist's marker stays on the road line (no drifting off it); when within about 400 m the camera zooms in tighter on both markers, tighter again under 120 m; it re-frames every ~8 m when close.
- [ ] **After minimising**: come back to the app: the map and cards no longer shake / sweep; one refresh instead of several.
- [ ] **Calls**: tap call / answer and time it; the console "Call quality" table has a new **Connect s** column (time from the tap to hearing each other). Try on strong Wi-Fi, then on a slow network (phone on 3G / throttled laptop): send me the rows.

## 19. Round after the PWA call test
- [ ] **Street names after assignment**: book and get assigned on the laptop (wide window) and on the phone: street names are readable at once, never just city / town names. With the scientist far away the map stays at street level around YOU and the purple road leads off towards them; the view widens to show both only as far as street names stay readable.
- [ ] **SOS emergency** is gone from the Found card (no row, no icon, no arrow).
- [ ] **Seen**: scientist opens the chat: your newest message changes Delivered -> **Seen** (live, within a second or two; at worst within ~5 s). Test with the scientist on the laptop page and you on the phone, and the other way round.
- [ ] **Timeline**: before payment the "Payment" step shows one box "Payment required / Pay now so your scientist can start the journey to you." directly under the Payment step; nothing under "Sample code" until collected; after the scientist taps "Sample collected: issue the code" the 4 boxes (original design) appear under the Sample code step. The "appears here once collected" sentence is gone.
- [ ] **Voice notes** from the phone are clearly louder on the other side (they get a boost with a limiter); no crackling when you shout; compare with a note from before.
- [ ] **Call timing**: console "Call quality" now has **Tap to talk s** (includes ringing and how long they took to answer) and **Join s (no ringing)** (the technical part). Send me both rows of a call, caller AND callee, on the installed iPhone app.
- [ ] Messages and calls feel quicker: the chat connection now starts as a websocket straight away.

## 20. Round after the back-gesture / call table
- [ ] **Back gesture**: installed iPhone app: swipe from the left edge on Home, the location screen, chat: nothing happens (no going back to an earlier screen, no leaving the app). Android installed app: back gesture / button does not step through earlier screens. Laptop Chrome: two-finger swipe left on the trackpad does not go back; pull-to-refresh bounce is off. iPhone Safari TAB: if you opened the link from another page, the edge swipe can still leave to that page (a web page cannot stop that).
- [ ] The app's own arrows (back on cards, close buttons) still work everywhere.
- [ ] **Scrolling**: lists, cards, the chat and the whole page scroll up and down normally on iPhone (installed + Safari), Android and laptop; only the sideways back swipe is blocked.
- [ ] **Chat picture**: send a photo to the scientist: it stays on screen the whole time (no blink while uploading or when it finishes). Same for a voice note and a file.
- [ ] **Calls**: console "Call quality": new column "Their jitter of me ms" (how the OTHER side receives YOU). Make 3 calls iPhone installed app <-> laptop browser and send me the rows. The verdicts now say which direction is weak ("YOUR voice reaches them unevenly") and no longer accuse a microphone just because the person was quiet.
- [ ] **Smoother playback**: the laptop browser now keeps a ~150 ms extra buffer for incoming call audio: "Patched %" on the browser side should drop. Tell me if the delay now feels too long.
- [ ] Join time on the installed app (console "Join s"): compare with the last table (4 to 13 s); the call engine is now downloaded in the background after the app opens.

## 21. Round after location / photo / call log
- [ ] **Location accuracy**: the first position it uses is now within about 50 m (or within about 150 m after 3 s) instead of up to 300 m. Stand somewhere you know (your door): the pin should sit on or next to it. It may take 1-2 s longer than last round. Tell me how far off it still is and where (iPhone app / Safari / laptop).
- [ ] **Photo from the scientist's page**: choose a photo: it appears in the chat at once with "Sending..." (no filename bubble first), the upload is much quicker (the photo is shrunk to a sharp 1600 px JPEG first), and it does not blink when it finishes. Same from the patient's chat. A PDF / Word file still goes as it is.
- [ ] **Broken-up audio fixes itself**: on a call where one side hears patched audio, the console log (comms log) shows "incoming audio was N% patched: jitter buffer raised to 300 ms"; the sound smooths out after a few seconds (a little more delay is the price).
- [ ] When testing calls with two devices side by side: put one on headphones or in another room. Side by side the microphones pick up the other device's speaker, and "Silent in / out %" is not meaningful.

## 22. Round after the cancel / zoom / auto-location / call log
- [ ] **Cancel with a call on**: on the Found screen start a call, then tap Cancel booking and confirm "Yes, cancel": the call ends at the same moment on BOTH phones (no separate hang up), also when the call is still ringing and when the scientist is calling you. Check from the scientist's side too: their call screen closes and the booking shows as cancelled.
- [ ] **At assignment**: both your pin and the scientist are in view (centred between you), still at street level; with the scientist far away the view stops at street level (zoom about 14) and widens no further. Laptop and phone.
- [ ] **PWA automatic location (iPhone installed app)**: close the app completely, open it: Home reads your position and lands on the location screen ALREADY zoomed on you (street level), not on the Lagos overview. Repeat 5 times, including right after a restart of the phone.
- [ ] **Call table**: a new **Device** column ("iPhone installed app", "Mac Chrome", "iPhone Safari", ...). Patched audio that only mirrors the other person's silence is no longer reported as a fault. Send me both rows of any call that still sounds bad.

## 23. Round after "Never -> Ask next time"
- [ ] **iPhone**: deny location (twice), see the reset card. Without closing the app, go to Settings (or the website settings) and change location from "Never" to "Ask next time" (or "Ask"), come back to LABLY: within about a second the reset / "location is off" card goes away and the normal "Enable your location" card shows (tap it: the iPhone asks again). Also try changing it to "Allow": the app moves on to the location screen by itself.
- [ ] Same on a laptop browser tab (lock icon -> Location -> Reset / Ask) and on the installed app on Android.
- [ ] Do it with the share sheet / app switcher in between (leave the app, change the setting, come back): it must notice when you return.

## 24. Network or provider? (new call measurements)
- [ ] Follow `docs/CALL_TEST_SHEET.md` (connection test first, then the 4 network tests, 3 calls each).
- [ ] The call table now also shows: **LiveKit edge** (region actually used), **Late-dropped %**, **Jitter buffer ms**, **Out kbps**, **Relay** (direct / TURN relay), **Net** (wifi / cellular), **Reconnects**, **LiveKit rates (worst)**, **First heard s**. Send me both rows of each call (or the whole table).
- [ ] After a call where the connection drops: Reconnects shows 1 or more, and the comms log says "connection lost: reconnecting".

## 25. Speed, web map, call table
- [ ] **Speed test the right way**: run `npm run phone` (the built app), not `npm run dev` (hundreds of unbundled files through ngrok). Open the app on the iPhone installed app and Mac Chrome: first open, then close and open again: the second open should be clearly quicker (the built files are now kept on the device).
- [ ] **Web map at assignment** (Mac Chrome and iPhone Safari tab): the camera waits a moment, then moves once to show you and the scientist (no jumpy restarts); compare with the installed app. If it still differs, tell me what it does (too wide, off-centre, does not move) and the window size.
- [ ] **Call table**: the "Discarded %" about 50 is normal (redundancy); no more "arrived too late" or "held audio back" verdicts from those two numbers.

## 26. Web zoom, picture sharpness, call table
- [ ] **Web at assignment**: on a laptop / wide browser window the camera now stops at a closer, street-reading zoom (street names readable) with you and the scientist between them; the phone / installed app is unchanged.
- [ ] **Pictures**: send the same photo as before from the phone: it is sharper (up to 2400 px, quality 92; photos under ~900 KB go as they are). Tell me if it still looks soft and whether it is in the chat bubble or when opened full size.
- [ ] **Call table**: "Patched %" now counts only audible patching (silence Chrome fills in while the other person is quiet no longer counts). Compare Mac rows with the last batch.
- [ ] **Edge**: try `LIVEKIT_URL=wss://<project>.eu.rtc.livekit.cloud` (see docs/CALL_TEST_SHEET.md), restart the backend, make 6 calls: "LiveKit edge" should be EU West every time.

## 13. Things that are NOT connected yet (do not expect them to work)
- "View result" button on the timeline (no lab-result system exists).
- The real **checkout page** (payment): only a placeholder card with a TODO exists.
- The scientist **photo upload screen** (the backend and `api/scientistApi.js` are ready; no attachment came through to build the screen from).
- The scientist photo upload screen in the scientist app (the dev console upload and the API exist).
- Speaker on iPhone (impossible from a web page; the button is hidden there).
- Payment: no provider; `PAYMENT_REQUIRED=true` waits for `markPaid` (dev route only).
