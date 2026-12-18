/*
 * Microphone settings for calls, with a switch to find out why audio sounds bad (A/B test on the same phone).
 *   open the app once with  ?audio=processed   (default: echo + noise cleaning + steady volume)
 *                           ?audio=echo        (echo cancelling only)
 *                           ?audio=raw         (no phone processing at all)
 * The choice is remembered on that device; the mode used is saved with every call's quality record
 * and shown in the console (/match-dev/console, "Call quality"), so you can compare modes call by call.
 */
const KEY = "lably_audio_mode";
const MODES = ["processed", "echo", "raw"];

export function getAudioMode() {
  try {
    const q = new URLSearchParams(window.location.search).get("audio");
    if (MODES.includes(q)) localStorage.setItem(KEY, q);
    const saved = localStorage.getItem(KEY);
    return MODES.includes(saved) ? saved : "processed";
  } catch {
    return "processed";
  }
}

// channelCount 1 = mono: a voice call needs one channel, and it halves what has to be encoded and sent.
export function micConstraints(mode = getAudioMode()) {
  if (mode === "raw") return { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
  if (mode === "echo") return { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
  return { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
}
