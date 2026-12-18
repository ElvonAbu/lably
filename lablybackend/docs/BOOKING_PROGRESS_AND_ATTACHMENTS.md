# Booking timeline, unread count, chat attachments

## Booking timeline  (`/booking-progress`)
Stages: booked -> assigned -> payment -> sample_code -> hub -> thank_you (rules in `services/bookingProgressCore.js`).

| Call | Who | What |
|---|---|---|
| `GET  /booking-progress/:jobId` | patient or matched scientist | `{ done: { key: ISO }, sampleCode, paymentRequired }` |
| `POST /booking-progress/:jobId/sample_code` | matched scientist | issues a 4-digit code, tells the patient (live + push) |
| `POST /booking-progress/:jobId/hub` | matched scientist | delivered to the hub; "thank you" follows |
| `POST /booking-progress/:jobId/payment-confirmed` | payment provider / testing (`MATCH_DEV_KEY` header) | only matters when `PAYMENT_REQUIRED=true` |

- booked / assigned come from `createdAt` / `acceptedAt`. Payment counts as done at assignment unless `PAYMENT_REQUIRED=true`.
- Every change is also sent as the normal `job_update` socket event, and `GET /testrequest/:id` returns it, as `progressView` (and the raw `progress`).
- When you add a payment provider, call `markPaid(jobId)` (services/bookingProgress.js) from its verified webhook.
- Order is enforced (hub needs the sample code, the code needs payment) and double taps are harmless.

## Unread messages
Already in the backend: `GET /conversations/:jobId` returns `unread`; `message:new` / `message:read` socket events. The Found card dot now uses them (`Frontend hooks/useUnreadMessages.js`).

## Chat attachments  (`POST /conversations/:jobId/attachments`)
Raw file in the body, its type in `Content-Type`; optional `?name=&dur=&clientId=`. Photos (jpeg/png/webp/gif/heic), voice notes (webm/ogg/mp4/mpeg/aac/wav/3gpp), PDF and Word files; max 8 MB; stored in MongoDB (`ChatFile`).
Messages now carry `attachment: { kind, name, mime, size, durationSec, url } | null`. `url` is a signed link (valid 6 h, fresh on every fetch of the messages): use `API_BASE + attachment.url` in `<img>`, `<audio>` or `<a>`. Files are served with Range support (iPhone voice notes need it) at `GET /chat-files/:fileId?exp=&sig=`.
Same rules as text: only the patient and the matched scientist, only while the booking is Matched/Approved, same rate limit.
`MESSAGE_RETENTION_DAYS` also removes old files.
To move files to Supabase Storage later, only `routes/conversations.js` (upload) and `routes/chatFiles.js` (serve) change.

Offline tests: `node --test tests/bookingProgress.test.mjs`
