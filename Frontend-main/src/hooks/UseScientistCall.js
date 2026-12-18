import { useCallback, useEffect, useMemo, useState } from "react";
import { useComms } from "../comms/commsContext";

/*
 * Call with the matched scientist, connected to the real call system
 * (comms/CommsProvider.jsx: LiveKit / Agora / Daily through the backend).
 * The call lives in CommsProvider, so closing the call page with the X never ends it;
 * only "End call" does.
 *
 * status: "idle" | "incoming" | "ringing" | "connected" | "ended"
 *   ringing   = calling, connecting
 *   connected = in the call (also while the connection is re-establishing)
 * status "incoming" = the scientist is calling you: the call page shows Accept / Decline. Only "rejoin"
 * (coming back to a call after the app was closed) keeps the full-screen screen in comms/CallOverlay.jsx.
 *
 * SPEAKER: a web page can only choose the audio output where the browser has setSinkId
 * (Chrome / Edge on Android and laptops). iPhone Safari and the installed iPhone app have no way
 * to do it: iOS picks earpiece / speaker / Bluetooth itself (the person uses the audio-route
 * control or the volume buttons). So `canSwitchSpeaker` is false there and the call page hides
 * the button instead of showing one that does nothing. (A Capacitor build could do it natively.)
 * Calls through Agora play their audio inside the SDK and are not switched by this.
 */
export function useScientistCall({ active, jobId }) {
  const { call, muted, connectedAt, startCall, cancel, hangup, toggleMute, accept, decline } = useComms();
  const [speaker, setSpeaker] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const mine = Boolean(active && jobId && call && String(call.jobId) === String(jobId));
  const raw = mine ? call.status : null;

  const status =
    raw === "ringing-in"
      ? "incoming"
      : raw === "connected" || raw === "reconnecting"
      ? "connected"
      : raw === "ringing-out" || raw === "connecting"
        ? "ringing"
        : raw === "ended"
          ? "ended"
          : "idle";

  // call timer
  useEffect(() => {
    if (status !== "connected" || !connectedAt) {
      setSeconds(0);
      return undefined;
    }
    const tick = () => setSeconds(Math.max(0, Math.floor((Date.now() - connectedAt) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [status, connectedAt]);

  useEffect(() => {
    if (status === "idle") setSpeaker(false);
  }, [status]);

  const canSwitchSpeaker = useMemo(
    () =>
      typeof HTMLMediaElement !== "undefined" &&
      "setSinkId" in HTMLMediaElement.prototype &&
      Boolean(navigator.mediaDevices?.enumerateDevices) &&
      !/iPhone|iPad|iPod/i.test(navigator.userAgent || ""),
    []
  );

  // loudspeaker on / off by moving the call's audio to the "speaker" output, or back to the default one
  const toggleSpeaker = useCallback(async () => {
    if (!canSwitchSpeaker) return;
    const next = !speaker;
    try {
      let sinkId = "";
      if (next) {
        const outputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audiooutput");
        const loud = outputs.find((d) => /speaker/i.test(d.label) && d.deviceId !== "default");
        if (!loud) return; // this phone does not list a separate speaker
        sinkId = loud.deviceId;
      }
      const els = [...document.querySelectorAll("audio")];
      await Promise.all(els.map((el) => el.setSinkId(sinkId)));
      setSpeaker(next);
    } catch {
      /* the browser refused: leave the button as it was */
    }
  }, [canSwitchSpeaker, speaker]);

  const start = useCallback(() => {
    if (!jobId) return;
    startCall(jobId);
  }, [jobId, startCall]);

  const end = useCallback(() => {
    if (raw === "ringing-out") cancel();
    else if (raw) hangup();
  }, [raw, cancel, hangup]);

  return {
    status,
    muted: mine ? muted : false,
    speaker,
    seconds,
    inCall: status === "ringing" || status === "connected",
    start,
    end,
    markConnected: () => {}, // the real call reports this by itself
    toggleMute,
    accept,
    decline,
    canSwitchSpeaker,
    toggleSpeaker,
  };
}

export function formatCallTime(total) {
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
