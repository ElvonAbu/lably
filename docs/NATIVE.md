# Native LABLY app: real phone-call screen (UNTESTED)

A thin Capacitor wrapper around the same web app. It loads your site (the fixed tunnel address in
`Frontend-main/capacitor.config.json`) and adds the system call screen: iPhone CallKit (lock screen "slide to answer",
Decline / Accept, system ringtone) and the Android call UI. The in-app call code (LiveKit / Agora) is unchanged.

Plugin: `@kapsula-chat/capacitor-push-calls` (PushKit + CallKit on iPhone, FCM + ConnectionService on Android).
It is a small third-party plugin: expect to fix small things on first run. Send me the error text.

## You need (one time)
1. **Apple Developer Program** (paid, about 99 USD/year). VoIP push and running on a real iPhone depend on it. Simulators cannot test this.
2. A Mac with Xcode, the iPhone plugged in (Developer Mode on: Settings > Privacy & Security).
3. A **bundle id**, default `com.lably.app` (change `appId` in `Frontend-main/capacitor.config.json` before step 1 if you want another).
4. Apple Developer > Certificates, IDs & Profiles > **Keys**: create a key with "Apple Push Notifications service (APNs)". Download the `.p8`
   (only once), note the **Key ID** and your **Team ID** (Membership page).
5. Android only: a Firebase project (console.firebase.google.com), add an Android app with the same bundle id, download
   `google-services.json` and a **service account key** (Project settings > Service accounts > Generate new private key).

## Backend (.env in lablybackend)
```
APNS_KEY_ID=...            APNS_TEAM_ID=...
APNS_BUNDLE_ID=com.lably.app
APNS_KEY_FILE=./secrets/AuthKey_XXXXXXXXXX.p8
FIREBASE_SERVICE_ACCOUNT_FILE=./secrets/firebase-service-account.json   (Android)
```
Create `lablybackend/secrets/`, put the files there (never commit them), then `npm run install:all` (adds firebase-admin) and restart.
Check: open `/native/health` while logged in; `apns: true` means the key is read.

## Build the app
```
bash scripts/native-setup.sh
npm run native:ios --prefix Frontend-main
```
In Xcode: select the **App** target > Signing & Capabilities: pick your Team; **+ Capability**: *Push Notifications* and
*Background Modes* (tick *Voice over IP*, *Audio*, *Remote notifications*). Press Run with the iPhone selected.
Keep `npm run phone` running: the app opens your tunnel address (`server.url` must equal your `TUNNEL_URL`; after changing it run `npx cap sync ios` and Run in Xcode).

## Test (two accounts, same as before)
1. In the app on the iPhone log in as B (scientist). The Debug log on `/call-test` should say `iPhone call token saved`.
2. Close the app, lock the phone. Mac (patient A): `/call-test` > Call.
3. Server log: `push to callee -> ios-voip accepted (sandbox)`. The iPhone shows the real call screen. Slide to answer.
4. Caller cancels before answering: the call screen should disappear when the app wakes and checks (up to a few seconds).
Android: same, after copying `google-services.json` to `Frontend-main/android/app/` and `npm run native:android --prefix Frontend-main`.

## Known limits (be aware)
- Answering from the LOCK screen: the call connects once iOS gives the app the microphone. With the web view this can need
  an unlock (Face ID) first. That is the part most likely to need work.
- iOS requires every VoIP push to show a call screen right away; the plugin does that. Do not send VoIP pushes for anything else.
- The call screen says "LABLY call" (names are not put in push messages). The in-app screen shows the real name.
- Apple sandbox keys vs TestFlight: the server tries sandbox first, then production. TestFlight/App Store builds need production.
- For a store release, remove `server.url` and build the web app into the app (then set the API address); this dev setup loads the live site.
- Fields sent in the push: callId, jobId, handle, displayName, handleType, video. If the plugin expects other names, its README
  (`node_modules/@kapsula-chat/capacitor-push-calls/README.md`) will say; tell me and I will match them.
