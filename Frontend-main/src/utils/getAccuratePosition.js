// Returns the BEST location fix instead of the first one.
//
// Why: getCurrentPosition({ enableHighAccuracy:false }) hands back the first
// answer the browser has, which is often a coarse Wi-Fi / IP / cell-tower guess
// (that is how you can end up in the wrong city). A real GPS fix takes a few
// seconds to "settle", so we listen with watchPosition, keep the most accurate
// reading, and stop as soon as it is good enough (or the time budget runs out).

const GOOD_ENOUGH_M = 50;     // stop immediately at this accuracy (metres)
const OK_AFTER_SOFT_M = 150;  // accept this once SOFT_MS has passed
const SOFT_MS = 3000; 
const MAX_USABLE_M = 1500;   // anything rougher is an IP guess, never use it
const HARD_MS = 15000;// never wait longer than this for a fix

// --- Denial counter -------------------------------------------------------
// Counts how many times the person actually answered "Don't Allow" (saved on
// this device, cleared again after a successful fix). A denial that comes back
// almost instantly is the phone answering from a saved "no", not a new tap, so
// it is not counted. Read it with getLocationDenialCount().
const DENIAL_KEY = "lably_location_denials";
const INSTANT_MS = 400;
const INSTANT_KEY = "lably_loc_instant";

// the browser answered "no" at once, without showing a prompt: it is refusing for good until it is reset
export const wasInstantlyDenied = () => {
  try {
    return localStorage.getItem(INSTANT_KEY) === "1";
  } catch {
    return false;
  }
};
export const clearInstantDenied = () => {
  try {
    localStorage.removeItem(INSTANT_KEY);
  } catch {
    /* storage unavailable */
  }
};

export function getLocationDenialCount() {
  try {
    return Number(JSON.parse(localStorage.getItem(DENIAL_KEY))?.count) || 0;
  } catch {
    return 0;
  }
}

export function resetLocationDenials() {
  try {
    localStorage.removeItem(DENIAL_KEY);
    localStorage.removeItem("lably_loc_reported");
    localStorage.removeItem(INSTANT_KEY);
  } catch {
    /* storage unavailable */
  }
}

function recordDenial() {
  try {
    localStorage.setItem(
      DENIAL_KEY,
      JSON.stringify({ count: getLocationDenialCount() + 1, last: Date.now() })
    );
  } catch {
    /* storage unavailable */
  }
}

const timeoutError = () => ({
  code: 3,
  message: "Could not get an accurate location",
  PERMISSION_DENIED: 1,
  POSITION_UNAVAILABLE: 2,
  TIMEOUT: 3,
});

export function getAccuratePosition({ onProgress } = {}) {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      reject({ code: 2, message: "Geolocation not supported" });
      return;
    }

    let best = null;
    let finished = false;
    let watchId = null;
    let softTimer = null;
    let hardTimer = null;
    const startedAt = Date.now();

    const cleanup = () => {
      finished = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      clearTimeout(softTimer);
      clearTimeout(hardTimer);
    };

    const done = () => {
      if (finished) return;
      cleanup();
      if (best && (best.coords.accuracy ?? Infinity) <= MAX_USABLE_M) {
        resetLocationDenials(); // permission works again
        resolve(best);
      } else {
        reject({ code: 2, message: "Only a rough location was available" });
      }
    };

    const fail = (error) => {
      if (finished) return;
      cleanup();
      reject(error);
    };

    const consider = (position) => {
      if (finished) return;
      const acc = position.coords.accuracy ?? Infinity;
      if (acc > MAX_USABLE_M) return; // too rough: keep waiting for a real fix
      if (!best || acc < (best.coords.accuracy ?? Infinity)) best = position;
      if (onProgress) onProgress(best);

      if (acc <= GOOD_ENOUGH_M) {
        done();
      } else if (
        Date.now() - startedAt >= SOFT_MS &&
        (best.coords.accuracy ?? Infinity) <= OK_AFTER_SOFT_M
      ) {
        done();
      }
    };

    watchId = navigator.geolocation.watchPosition(
      consider,
      (error) => {
        // Permission denied is final. Anything else: keep waiting until the
        // hard timer, then fall back to whatever we have.
        if (error.code === error.PERMISSION_DENIED) {
          if (Date.now() - startedAt > INSTANT_MS) recordDenial();
          else {
            try {
              localStorage.setItem(INSTANT_KEY, "1");
            } catch {
              /* storage unavailable */
            }
          }
          fail(error);
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: HARD_MS }
    );

    // FAST PATH: ask for a quick (Wi-Fi / last known, up to 2 minutes old) position at the same time as the GPS
    // one. It usually answers in a fraction of a second; the GPS watch above keeps improving on it.
    navigator.geolocation.getCurrentPosition((p) => {
      if (Date.now() - p.timestamp <= 60000) consider(p); // ignore an old position from somewhere you no longer are
    }, () => {}, {
      enableHighAccuracy: false,
      maximumAge: 60000,
      timeout: 2500,
    });

    // After SOFT_MS take the best fix if it is reasonably good.
    softTimer = setTimeout(() => {
      if (best && (best.coords.accuracy ?? Infinity) <= OK_AFTER_SOFT_M) done();
    }, SOFT_MS);

    // Hard stop: use the best usable fix we saw. If there never was one,
    // fail (the caller shows its "couldn't find you" help) rather than
    // falling back to a rough IP-based position.
    hardTimer = setTimeout(() => {
      if (finished) return;
      if (best) {
        done();
        return;
      }
      fail(timeoutError());
    }, HARD_MS);
  });
}
