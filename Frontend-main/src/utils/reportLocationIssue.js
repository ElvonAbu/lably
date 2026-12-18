import { apiClient } from "../api/apiClient";

/*
 * Tells the backend how many times this person tapped "Don't Allow" on the
 * location prompt (see the counter in getAccuratePosition.js), so you can see how
 * many users get stuck: POST /location-issues, summary at GET /location-issues/summary.
 *
 * Fire and forget: it never blocks or breaks the app, and the same count is not
 * sent twice. count 0 means "location works again".
 */
const SENT_KEY = "lably_loc_reported";
const DEVICE_KEY = "lably_device_id";

function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "unknown-device";
  }
}

function getPlatform() {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua) || (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.platform))) return "ios";
  if (/Android/i.test(ua)) return "android";
  if (/Windows|Macintosh|Linux|CrOS/i.test(ua)) return "desktop";
  return "other";
}

export function reportLocationIssue(count, permissionState = "unknown") {
  try {
    if (localStorage.getItem(SENT_KEY) === String(count)) return;
  } catch {
    /* storage unavailable: just send */
  }

  const standalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches === true ||
    navigator.standalone === true;

  apiClient("/location-issues", {
    method: "POST",
    body: JSON.stringify({
      deviceId: getDeviceId(),
      count,
      permissionState,
      standalone,
      platform: getPlatform(),
    }),
  })
    .then(() => {
      try {
        localStorage.setItem(SENT_KEY, String(count));
      } catch {
        /* ignore */
      }
    })
    .catch(() => {
      /* offline or logged out: it is sent again at the next denial */
    });
}
