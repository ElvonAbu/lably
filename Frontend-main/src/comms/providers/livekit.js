/**
 * Audio settings for weak mobile networks (Opus, voice only). Change these three lines to tune:
 *   MAX_BITRATE : cap for what this phone sends (bits/s). ~20 kbps is clear speech and survives weak 3G.
 *   DTX         : stop sending during silence (saves data; Opus also adds comfort noise on the other side).
 *   RED         : duplicate every audio packet. Better against packet loss but roughly doubles the data,
 *                 so it is OFF; Opus's own built-in loss recovery (in-band FEC) is used instead.
 */
const MAX_BITRATE = 20_000;
const DTX = true;
const RED = false;

/** LiveKit adapter. join = { url, token, iceServers?, forceRelay? } (iceServers = TURN from our backend, see services/turn.js) */
export default async function createEngine(h) {
  const { Room, RoomEvent, Track, LocalAudioTrack, createLocalAudioTrack } = await import("livekit-client");
  let room = null;
  let pub = null;
  let leaving = false;

  const publish = async (micTrack) => {
    let t;
    try {
      t = new LocalAudioTrack(micTrack);
    } catch {
      t = await createLocalAudioTrack({ echoCancellation: true, noiseSuppression: true, autoGainControl: true });
    }
    pub = await room.localParticipant.publishTrack(t, { source: Track.Source.Microphone, name: "microphone" });
  };

  const heard = new Set(); // incoming audio tracks (their jitter buffer can be raised while the call runs)
  return {
    // the receiving side raises / lowers how much audio it holds back before playing (seconds)
    // where this call really runs: the LiveKit edge region we were routed to
    info() {
      return { region: room?.serverInfo?.region || null };
    },
    setPlayoutDelay(sec) {
      heard.forEach((t) => {
        try {
          t.setPlayoutDelay?.(sec);
        } catch {
          /* this browser cannot change it */
        }
      });
    },
    async connect(join, micTrack) {
      room = new Room({
        publishDefaults: { dtx: DTX, red: RED, forceStereo: false, audioPreset: { maxBitrate: MAX_BITRATE } },
      });
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind === Track.Kind.Audio) {
          // a small extra jitter buffer: trades ~150 ms of delay for far fewer "patched up" gaps when the connection is uneven
          try {
            track.setPlayoutDelay?.(0.15);
          } catch {
            /* this browser cannot change it */
          }
          heard.add(track);
          const el = track.attach();
          el.dataset.lablyCall = "1";
          document.body.appendChild(el);
          h.onRemoteJoined();
        }
      });
      room.on(RoomEvent.TrackUnsubscribed, (track) => {
        heard.delete(track);
        track.detach().forEach((e) => e.remove());
      });
      room.on(RoomEvent.ParticipantConnected, () => h.onRemoteJoined());
      room.on(RoomEvent.ParticipantDisconnected, () => h.onRemoteLeft());
      room.on(RoomEvent.Reconnecting, () => h.onReconnecting());
      room.on(RoomEvent.ConnectionQualityChanged, (q, p) => {
        if (p?.isLocal) h.onQuality?.(q); // "excellent" | "good" | "poor" | "lost"
      });
      room.on(RoomEvent.Reconnected, () => h.onReconnected());
      room.on(RoomEvent.AudioPlaybackStatusChanged, () => h.onNeedsAudioTap(!room.canPlaybackAudio));
      room.on(RoomEvent.Disconnected, (reason) => {
        if (!leaving) h.onDisconnected(`reason ${reason}`);
      });
      // TURN relay from our backend: lets the call connect on carriers / firewalls that block direct audio.
      // (When given, these replace LiveKit's own ICE servers; with none, LiveKit's built-in relay is used.)
      const connectOpts = {};
      if (Array.isArray(join.iceServers) && join.iceServers.length) {
        connectOpts.rtcConfig = {
          iceServers: join.iceServers,
          ...(join.forceRelay ? { iceTransportPolicy: "relay" } : {}), // test mode: proves the relay works
        };
        h.log(`TURN relay on (${join.iceServers.length} servers${join.forceRelay ? ", relay forced for testing" : ""})`);
      } else {
        h.log("TURN relay: none sent, using LiveKit's own");
      }
      await room.connect(join.url, join.token, connectOpts);
      if (micTrack) {
        try {
          await publish(micTrack);
        } catch (e) {
          h.log(`mic publish failed: ${e?.message || e}`);
        }
      }
      room.startAudio().catch(() => {});
      h.onNeedsAudioTap(!room.canPlaybackAudio);
      if (room.remoteParticipants.size > 0) h.onRemoteJoined();
    },
    hasMic: () => !!pub,
    remoteCount: () => room?.remoteParticipants.size || 0,
    async setMic(t) {
      await publish(t);
    },
    async setMuted(m) {
      if (!pub) return;
      if (m) await pub.mute();
      else await pub.unmute();
    },
    async startAudio() {
      await room?.startAudio();
      h.onNeedsAudioTap(!room?.canPlaybackAudio);
    },
    async leave() {
      leaving = true;
      try {
        await room?.disconnect();
      } catch {
        /* closed */
      }
    },
  };
}
