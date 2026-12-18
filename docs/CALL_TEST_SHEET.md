# Call quality: how to tell network from provider

Everything the app measures comes from the browser's own WebRTC statistics (getStats) on each phone/laptop, saved per
call and shown in `/match-dev/console` -> section 8. The only invented number is **MOS** (a formula on delay, jitter and
loss): ignore it for deciding anything; it cannot see playback problems.

## Before the tests (2 minutes)
1. Run LiveKit's connection test on BOTH devices, on each network you will use: https://livekit.io/connection-test
   (WebSocket, WebRTC, TURN, reconnect, closest cloud region). Screenshot the results.
2. Mac Chrome: open `chrome://webrtc-internals` in another tab during a call for the raw numbers.
3. Mac: choose the built-in speakers (no Bluetooth) and close other heavy tabs; Chrome: Settings > Performance > Energy Saver off.

## The tests (3 calls each, 3-5 minutes, same two devices)
| Test | iPhone (installed app) | Mac Chrome | What it separates |
|---|---|---|---|
| 1 | Home Wi-Fi | Same Wi-Fi | baseline |
| 2 | Mobile data | Wi-Fi | is it the shared Wi-Fi? |
| 3 | Another Wi-Fi | Another Wi-Fi | is it this ISP? |
| 4 | Mobile data | Phone hotspot (other SIM) | two independent connections |

Then repeat test 1 with the other providers (the scientist page has a "Call provider" list: LiveKit / Agora / Daily when
their keys are set). The report has a Provider column, so the rows compare directly.

## How to read a row
| You see | It means |
|---|---|
| High RTT / jitter, **Late-dropped %** up, **Jitter buffer ms** up, Patched up | packets arrive late: network path or provider route |
| Patched up but Late-dropped ~0, Jitter buffer small, loss 0 | the device is struggling to play it (CPU, power saving, Bluetooth, tab throttling) |
| **Relay = TURN relay** | no direct path; stutter risk, extra delay |
| **LiveKit edge** | which LiveKit region the call really ran on (compare Lagos users to the African region) |
| **Reconnects** > 0, **LiveKit rates** = poor/lost | the connection itself dropped or degraded |
| **First heard s** high | slow to become audible after connecting |
| Join s high on both devices at the same moment | shared network or the server route |
| "Their jitter of me" high | YOUR upload is the weak link |

## Regions (checked in LiveKit's docs)
- LiveKit Cloud has an **africa** region group (South Africa, one location, no in-region redundancy).
- By default it routes each user to the nearest region automatically.
- Forcing a region is "protocol-based region pinning": available on the **Scale plan or higher**, enabled by LiveKit support,
  and it turns OFF automatic failover to the nearest region. Do not pin until the "LiveKit edge" column shows you are on a
  far region AND the tests show it matters.

## Keeping calls on the nearest servers (no paid plan needed to try)
LiveKit's normal address (`wss://<project>.livekit.cloud`) picks a server for each client at connect time. Your table showed
some calls landing on **Saudi Arabia** (the iPhone then had 1.4 s and 3.3 s delays, score 1.0 / 1.7) and others on **EU West B**
(140-220 ms). To keep every call on European servers, put the regional address in the backend `.env` and restart:

    LIVEKIT_URL=wss://<project>.eu.rtc.livekit.cloud

(same project name, `.eu.rtc.` added). Then check the "LiveKit edge" column: it should read EU West for every call.
This is different from "region pinning", which is a paid-plan setting.
