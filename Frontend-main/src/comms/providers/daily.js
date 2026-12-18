/**
 * Daily adapter. join = { url, token }. Remote audio is played by us (call-object mode).
 * First tries the shared microphone track (same input as the other providers). If Daily refuses it,
 * it retries once letting Daily open its own mic, and logs why.
 */
const fmt = (e) => {
  if (!e) return "unknown error";
  if (typeof e === "string") return e;
  const base = e.errorMsg || e.error?.msg || e.message;
  if (base) return base;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
};

export default async function createEngine(h) {
  const Daily = (await import("@daily-co/daily-js")).default;
  let call = null;
  let leaving = false;
  let hasMic = false;
  const els = new Map();
  const remoteCount = () => (call ? Object.values(call.participants()).filter((p) => !p.local).length : 0);

  const wire = (c) => {
    c.on("track-started", (e) => {
      if (e.track?.kind !== "audio" || e.participant?.local) return;
      let el = els.get(e.participant.session_id);
      if (!el) {
        el = document.createElement("audio");
        el.autoplay = true;
        el.volume = 1;
        el.setAttribute("playsinline", "");
        el.dataset.lablyCall = "1";
        document.body.appendChild(el);
        els.set(e.participant.session_id, el);
      }
      el.srcObject = new MediaStream([e.track]);
      el.play().catch(() => h.onNeedsAudioTap(true));
      h.onRemoteJoined();
    });
    c.on("track-stopped", (e) => {
      if (e.track?.kind !== "audio" || e.participant?.local) return;
      const el = els.get(e.participant?.session_id);
      if (el) {
        el.remove();
        els.delete(e.participant.session_id);
      }
    });
    c.on("participant-joined", (e) => {
      if (!e.participant?.local) h.onRemoteJoined();
    });
    c.on("participant-left", (e) => {
      if (!e.participant?.local) h.onRemoteLeft();
    });
    c.on("joined-meeting", () => {
      h.log("joined the meeting");
      if (remoteCount() > 0) h.onRemoteJoined();
    });
    c.on("network-connection", (e) => {
      if (e.event === "interrupted") h.onReconnecting();
      else if (e.event === "connected") h.onReconnected();
    });
    c.on("left-meeting", () => {
      if (!leaving) h.onDisconnected("left-meeting");
    });
    c.on("error", (e) => h.log(`error: ${fmt(e)}`));
    c.on("nonfatal-error", (e) => h.log(`warning: ${fmt(e)}`));
  };

  const destroyCall = async () => {
    leaving = true;
    els.forEach((el) => el.remove());
    els.clear();
    try {
      await call?.leave();
    } catch {
      /* closed */
    }
    try {
      call?.destroy();
    } catch {
      /* closed */
    }
    call = null;
  };

  const attempt = async (join, audioSource) => {
    leaving = false;
    call = Daily.createCallObject({ audioSource, videoSource: false });
    wire(call);
    await call.join({ url: join.url, token: join.token });
  };

  return {
    async connect(join, micTrack) {
      try {
        await attempt(join, micTrack || false);
        hasMic = !!micTrack;
      } catch (e1) {
        h.log(`join failed with the shared mic: ${fmt(e1)}. Retrying with Daily's own mic.`);
        await destroyCall();
        await attempt(join, true);
        hasMic = true;
      }
    },
    hasMic: () => hasMic,
    remoteCount,
    async setMic(t) {
      await call.updateInputSettings({ audio: { customTrack: t } });
      hasMic = true;
    },
    async setMuted(m) {
      call.setLocalAudio(!m);
    },
    async startAudio() {
      els.forEach((el) => el.play().catch(() => {}));
      h.onNeedsAudioTap(false);
    },
    async leave() {
      await destroyCall();
    },
  };
}
