# Alerts when the app is closed (Web Push) and testing on an iPhone

## What you get
A notification on a locked/closed phone for: an incoming call ("Incoming LABLY call"), a cancelled or unanswered call ("Missed LABLY call",
replaces the ringing one), and a new chat message. Tapping it opens LABLY on the incoming-call screen. Wording is generic (no names, no test details).
It is a notification, not a full-screen phone ring (that needs a native app later). Android Chrome works directly; iPhone needs iOS 16.4+ and the app on the Home Screen.

## One-time setup (a trusted https address is REQUIRED; phones refuse alerts on a self-signed 172.x.x.x address)
1. Set up a fixed Cloudflare address: docs/CLOUDFLARE_TUNNEL.md (you get `CLOUDFLARE_TUNNEL_TOKEN` and `TUNNEL_URL`).
2. `lablybackend/.env`: add `CLOUDFLARE_TUNNEL_TOKEN`, `TUNNEL_URL`, `TUNNEL_TARGET=frontend`. Put a real email in `VAPID_SUBJECT=mailto:...` (the push keys are already generated).
3. `npm run install:all`, then `npm run dev`. Look for `[tunnel] tunnel open: https://<your domain>`.
4. Use `https://<your domain>` on BOTH the computer and the phone from now on (the old 172.x.x.x address is no longer needed).
   The app talks to the backend through the same address (no certificate trust problems, no websocket flakiness).

## Slow first load through the tunnel? Use fast mode
`npm run dev` sends hundreds of separate files, and each one makes a round trip through the tunnel, so a phone feels slow even on good internet.
Use **`npm run phone`** instead: it builds the app once and serves the built files (a few chunks; the call providers load only when a call starts).
Needs `TUNNEL_TARGET=frontend`. After you change frontend code, stop it and run `npm run phone` again (it rebuilds). Keep `npm run dev` for coding on the computer.

`/call-test` exists in `npm run phone` only because `Frontend-main/.env` has `VITE_DEV_TOOLS=true` (it is read when the app is built, so rebuild after changing it).
Remove that line before a real production build. You log in again on the tunnel address: logins are not shared with the old 172.x.x.x address.
A crashing page now shows an error message with a Reload button instead of a blank screen; send that text if you see it.

## Test (iPhone)
1. Safari: open `https://<your domain>`, log in. Tap Share, **Add to Home Screen**. Open LABLY from the Home Screen icon (not Safari).
2. Open `/call-test`. Tap **Turn on alerts**, allow. (Or tap the small "Turn on call alerts" button at the bottom left of any page.)
3. Tap **Send test in 10 s**, then close the app and lock the phone. A "LABLY test alert" should appear within about 10 seconds.
4. Real flow: from the other device call this phone with the app closed: you should get "Incoming LABLY call"; tap it, then Answer. Hang up before answering: it changes to "Missed LABLY call".
Android: same, but no Home Screen step is needed.

## If nothing arrives: use the panel on /call-test
`/call-test` now has an "Alerts when the app is closed" panel that checks every link and prints a **Next step**: this phone (Home Screen app?, permission, service worker, subscription),
the server (keys, web-push package installed, devices registered for your login, the result of the last send including the push service's refusal reason).
Buttons: **Turn on alerts**, **Local test** (the phone shows a banner by itself: proves the phone can show alerts), **Send now** (reports Apple's/Google's answer immediately), **Send in 10 s**, **Refresh**.
Local test works but Send now does not -> look at the "Refused" reason or the backend log lines starting with `push to`.
Do all of this inside the Home Screen app, logged in there (a Home Screen app has its own login and storage, separate from Safari).

## Using /call-test inside the Home Screen app (no address bar there)
In the Home Screen app, a small dark **Dev tools** button sits at the top right of every page (it exists because `VITE_DEV_TOOLS=true`). Tap it to open `/call-test`; use **Back to the app** to return.
Do the alert checks THERE. In Safari (a normal tab) iPhone has no alerts API, so Turn on alerts / Local test fail and say so; that is expected, not a bug.

## Error "'text/html' is not a valid JavaScript MIME type"
The phone kept an old copy of the page after you rebuilt or switched between `npm run dev` and `npm run phone`. It now reloads itself once, and `npm run phone` marks the page shell as never-cache.
One-time cleanup for an already-affected phone: delete LABLY from the Home Screen, Settings > Apps > Safari > Advanced > Website Data > remove the old tunnel entry, then Add to Home Screen again and turn alerts on again.

## Older checklist
- `/call-test` shows the alert status: "needs-install" = open it from the Home Screen icon; "denied" = allow notifications for LABLY in the phone's settings.
- Backend log lines starting with `push` show send errors. "push_not_configured" = VAPID keys missing; "no_devices" = alerts were never turned on for this login.
- iPhone: Focus / Do Not Disturb silences alerts; the Home Screen app must have been opened at least once after turning alerts on.
