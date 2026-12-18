import { useCallback, useEffect, useRef, useState } from "react";

export const MAX_VOICE_SECONDS = 120;

function pickMimeType() {
  if (typeof MediaRecorder === "undefined") return "";
  const options = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"];
  return options.find((t) => MediaRecorder.isTypeSupported(t)) || "";
}

/*
 * Records a voice note with the microphone.
 *   start()  → asks for the mic and starts recording
 *   stop()   → resolves { blob, seconds } so the caller can send it
 *   cancel() → throws the recording away
 * Recording stops by itself at MAX_VOICE_SECONDS (and is then sent via onAutoStop).
 */
export function useVoiceRecorder({ onAutoStop } = {}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState(null);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const audioCtxRef = useRef(null); // the loudness boost (closed again with the recording)
  const chunksRef = useRef([]);
  const startedAtRef = useRef(0);
  const timerRef = useRef(null);
  const onAutoStopRef = useRef(onAutoStop);
  onAutoStopRef.current = onAutoStop;

  const release = useCallback(() => {
    clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    audioCtxRef.current?.close?.().catch?.(() => {});
    audioCtxRef.current = null;
    recorderRef.current = null;
    setRecording(false);
    setSeconds(0);
  }, []);

  const finish = useCallback(
    (keep) =>
      new Promise((resolve) => {
        const recorder = recorderRef.current;
        if (!recorder) return resolve(null);

        const secs = Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000));
        recorder.onstop = () => {
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });
          chunksRef.current = [];
          release();
          resolve(keep && blob.size > 0 ? { blob, seconds: secs } : null);
        };
        try {
          recorder.stop();
        } catch {
          release();
          resolve(null);
        }
      }),
    [release]
  );

  const start = useCallback(async () => {
    setError(null);

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Voice notes are not supported on this browser.");
      return false;
    }

    try {
      // A voice note has no echo to cancel, and the phone's call-style processing is what makes recordings sound
      // thin and "telephone"-like. Keep noise cleaning and a steady level, drop the echo canceller.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true, channelCount: { ideal: 1 } },
      });
      streamRef.current = stream;

      // Phone microphones record quietly. Lift the level ~2.4x and let a compressor tame the loud parts,
      // so the voice note is clearly audible without crackling. If anything here is unavailable, the plain mic is used.
      let recStream = stream;
      try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        const ctx = new Ctx();
        const source = ctx.createMediaStreamSource(stream);
        const gain = ctx.createGain();
        gain.gain.value = 2.4;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -18;
        limiter.knee.value = 20;
        limiter.ratio.value = 6;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.2;
        const dest = ctx.createMediaStreamDestination();
        source.connect(gain);
        gain.connect(limiter);
        limiter.connect(dest);
        if (ctx.state === "suspended") await ctx.resume();
        audioCtxRef.current = ctx;
        recStream = dest.stream;
      } catch {
        recStream = stream;
      }

      const mimeType = pickMimeType();
      const recorder = new MediaRecorder(recStream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64000 }); // clear speech, small file
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.start();

      startedAtRef.current = Date.now();
      setSeconds(0);
      setRecording(true);

      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setSeconds(secs);
        if (secs >= MAX_VOICE_SECONDS) {
          finish(true).then((result) => result && onAutoStopRef.current?.(result));
        }
      }, 250);
      return true;
    } catch (e) {
      release();
      setError(
        e && e.name === "NotAllowedError"
          ? "Microphone access was blocked. Allow it in your browser settings."
          : "Could not start recording."
      );
      return false;
    }
  }, [finish, release]);

  const stop = useCallback(() => finish(true), [finish]);
  const cancel = useCallback(() => finish(false), [finish]);

  // leaving the page releases the microphone
  useEffect(
    () => () => {
      clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    []
  );

  return { recording, seconds, error, start, stop, cancel, clearError: () => setError(null) };
}
