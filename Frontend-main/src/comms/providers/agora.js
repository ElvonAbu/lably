/** Agora adapter. join = { appId, channel, token (may be null), uid } */
export default async function createEngine(h) {
  const AgoraRTC = (await import("agora-rtc-sdk-ng")).default;
  try {
    AgoraRTC.setLogLevel(3);
  } catch {
    /* optional */
  }
  let client = null;
  let track = null;
  let leaving = false;

  // speech_standard = mono voice at 24 kbps (was music_standard, 40 kbps): better on weak mobile data
  const publish = async (micTrack) => {
    track = AgoraRTC.createCustomAudioTrack({ mediaStreamTrack: micTrack, encoderConfig: "speech_standard" });
    await client.publish([track]);
  };

  return {
    async connect(join, micTrack) {
      client = AgoraRTC.createClient({ mode: "rtc", codec: "vp8" });
      client.on("user-published", async (user, mediaType) => {
        await client.subscribe(user, mediaType);
        if (mediaType === "audio") {
          user.audioTrack?.play();
          h.onRemoteJoined();
        }
      });
      client.on("user-joined", () => h.onRemoteJoined());
      client.on("user-left", () => h.onRemoteLeft());
      client.on("connection-state-change", (cur, prev, reason) => {
        h.log(`state ${prev} -> ${cur} ${reason || ""}`);
        if (cur === "RECONNECTING") h.onReconnecting();
        else if (cur === "CONNECTED" && prev === "RECONNECTING") h.onReconnected();
        else if (cur === "DISCONNECTED" && !leaving) h.onDisconnected(reason || "disconnected");
      });
      AgoraRTC.onAutoplayFailed = () => h.onNeedsAudioTap(true);
      await client.join(join.appId, join.channel, join.token || null, join.uid);
      if (micTrack) {
        try {
          await publish(micTrack);
        } catch (e) {
          h.log(`mic publish failed: ${e?.message || e}`);
        }
      }
      if (client.remoteUsers.length > 0) h.onRemoteJoined();
    },
    hasMic: () => !!track,
    remoteCount: () => client?.remoteUsers.length || 0,
    async setMic(t) {
      await publish(t);
    },
    async setMuted(m) {
      await track?.setMuted(m);
    },
    async startAudio() {
      client?.remoteUsers.forEach((u) => u.audioTrack?.play());
      h.onNeedsAudioTap(false);
    },
    async leave() {
      leaving = true;
      try {
        track?.close();
      } catch {
        /* closed */
      }
      try {
        await client?.leave();
      } catch {
        /* closed */
      }
    },
  };
}
