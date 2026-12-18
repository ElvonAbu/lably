# Accepting a job from a normal email (phone or laptop)   <!-- CHANGED (Claude, cloudflare-migration #4): rewritten for Cloudflare -->

`npm run dev` starts THREE things: backend, frontend and a Cloudflare tunnel with a health listener.
The offer email's **Accept** link opens a page on the tunnel's public address, so it works from any phone or laptop, with
no browser warning page. Setup (including the fixed address): **docs/CLOUDFLARE_TUNNEL.md**.

No `publicBaseUrl` edit is needed: the backend reads the tunnel address by itself (if `publicBaseUrl` IS set in `.env` it wins).
Without `cloudflared` installed nothing breaks: the tunnel part prints a hint and stops, backend and frontend keep running.

## Health listener
- The console shows lines starting with `[tunnel]`: `tunnel open: https://...`, `UP ... (143 ms)`, `DOWN ... (reason)`.
- Every 15 s it requests the public address over the real internet path. Look any time: `http://127.0.0.1:4041/status`.
- The link in an email keeps the address it was sent with. A QUICK tunnel changes address on every start: send a NEW offer after restarting.

## Test it
1. Seed scientists that email YOU (offers land in your normal inbox):

       https://localhost:3000/match-dev/seed?lat=<pin lat>&lng=<pin lng>&email=you@gmail.com

   Each gets an address like `you+seed+sci-near@gmail.com` (Gmail, Outlook.com, iCloud, Fastmail, Proton support "+").
2. Start a request in the app. Offer emails arrive as scientists are notified.
3. Open the email on your phone or laptop, tap **Accept this test**, then the button on the page. First accept wins.
   Offers stay open `MATCH_REPLY_WAIT_SECONDS` seconds (set it higher, e.g. 180, while testing from email).
