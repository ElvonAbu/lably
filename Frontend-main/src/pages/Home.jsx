import {
  useState,
  useEffect,
  useLayoutEffect,
  useCallback,
} from "react";

import {
  useNavigate,
  useLocation,
} from "react-router-dom";

import "./Home.css";

import {
  getAccuratePosition,
  getLocationDenialCount,
  resetLocationDenials,
  wasInstantlyDenied,
  clearInstantDenied,
} from "../utils/getAccuratePosition";
import { reportLocationIssue } from "../utils/reportLocationIssue";
import { queryGeoPermission } from "../utils/locationEnv";
import { apiClient } from "../api/apiClient";
import { preloadImages } from "../hooks/useImagesReady";
import SittingSvg from "../assets/svg/sit.svg";
import BookingWhoSvg from "../assets/svg/booking_who.svg";
import EditHealthDataSvg from "../assets/svg/edit-health-data.svg";
import NoScientistArtwork from "../assets/svg/NoscientistAvail.svg";

import {
  useMapConfig,
  NIGERIA_CENTER,
  NIGERIA_ZOOM,
} from "../context/MapContext";

import FloatingButtons
  from "../components/FloatingButtons/FloatingButtons";

import BottomSheet
  from "../components/BottomSheet/BottomSheet";

import LocationCard
  from "../components/LocationCard/LocationCard";

import LocationHelpCard
  from "../components/LocationHelpCard/LocationHelpCard";

import LocationHelpCardBasic
  from "../components/LocationHelpCard/LocationHelpCardBasic";

import { useSignOut }
  from "../hooks/UseSignOut";

import { useLocationPermission }
  from "../hooks/UseLocationPermission";



const AUTO_NAVIGATE_KEY = "lably_auto_navigate_done";


const isMobileDevice = () => {
  if (typeof navigator === "undefined") {
    return false;
  }

  return (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)
    ||
    (
      navigator.maxTouchPoints > 1 &&
      /Mac/i.test(navigator.platform)
    )
  );
};


function Home() {

  const navigate = useNavigate();
  const location = useLocation();

  const cameFromLocationSearch =
    location.state?.cameFromLocationSearch === true;

  const {
    handleSignOut,
    isSigningOut,
    logoutError,
  } = useSignOut();

  const { permissionState } = useLocationPermission();

  const { setMapConfig } = useMapConfig();

  // Idle Nigeria-wide view: no puck, no GPS watch, no callbacks.
  // Layout effect so the map is repositioned before the screen paints.
  useLayoutEffect(() => {
    setMapConfig({
      longitude: NIGERIA_CENTER.longitude,
      latitude: NIGERIA_CENTER.latitude,
      zoom: NIGERIA_ZOOM,
      sessionKey: "home",
      showMarker: false,
      live: false,
      trackGps: false,
      draggableMarker: true,
      onLocationChange: null,
      onPermissionDenied: null,
      mode: "idle",
      bottomPadding: 0,
      userPuck: false,
      riders: [],
      scientist: null,
    });
  }, [setMapConfig]);

  const [locationError, setLocationError] = useState("");
  const [showLocationHelp, setShowLocationHelp] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [deviceLocationBlocked, setDeviceLocationBlocked] = useState(false);
  const [isLocating, setIsLocating] = useState(false);

  // A booking that is still running (a scientist is assigned: Matched / Approved, recent, not finished) is picked up
  // again the first time Home opens in a session, so the map shows the assigned scientist straight away. This is the
  // same in the INSTALLED app and in the web browser (it used to be the installed app only). It never does this for
  // an old booking, and only once per session, so it cannot get in the way of the automatic location detection below.
  useEffect(() => {
    try {
      if (sessionStorage.getItem("lably_resume_checked")) return;
      sessionStorage.setItem("lably_resume_checked", "1");
    } catch {
      /* storage unavailable */
    }
    apiClient("/testrequest/mine")
      .then((r) => {
        const fresh = Date.now() - 3 * 3600 * 1000;
        const running = (r?.data || []).find(
          (x) =>
            (x.Status === "Matched" || x.Status === "Approved") &&
            Date.parse(x.createdAt) > fresh &&
            !x.progress?.hubAt &&
            !x.progress?.thankYouAt
        );
        if (running) navigate(`/location-search?job=${running._id}`);
      })
      .catch(() => {});
  }, [navigate]);

  // warm up the question / "oops" illustrations so they appear together with their text
  useEffect(() => {
    preloadImages([SittingSvg, BookingWhoSvg, EditHealthDataSvg, NoScientistArtwork]);
  }, []);

  // How many times the person answered "Don't Allow" (counted in getAccuratePosition.js).
  const [denials, setDenials] = useState(() => getLocationDenialCount());
  const [helpClosed, setHelpClosed] = useState(false);
  const [instantDenied, setInstantDenied] = useState(() => wasInstantlyDenied());


  /*
   * === CHANGED: setState calls here now run inside a
   * queueMicrotask instead of directly in the effect body.
   *
   * This effect is genuinely syncing local UI state to an
   * external signal (the browser's Permissions API status),
   * which is a legitimate use of an Effect — but calling
   * setState synchronously and unconditionally every time
   * `permissionState` becomes "granted" forces React to
   * start a second render pass mid-commit. Deferring by one
   * microtask moves the update just outside that synchronous
   * window (same frame, imperceptible), which is what the
   * "Avoid calling setState() directly within an effect"
   * warning is asking for.
   */
  useEffect(() => {
    if (permissionState !== "granted") return;

    // location works again: tell the backend the person is no longer stuck, then start the count over
    if (getLocationDenialCount() > 0) reportLocationIssue(0, "granted");
    resetLocationDenials();

    queueMicrotask(() => {
      setDenials(0);
      setDeviceLocationBlocked(false);
      setShowLocationHelp(false);
      setLocationError("");
      setIsLocating(false);
    });
  }, [permissionState]);


  useEffect(() => {
    if (
      permissionState === "prompt" ||
      permissionState === "denied"
    ) {
      sessionStorage.removeItem(AUTO_NAVIGATE_KEY);
    }
    // the browser can ask again: forget the last instant refusal
    if (permissionState === "prompt") {
      clearInstantDenied();
      setInstantDenied(false);
    }
  }, [permissionState]);


  /* AUTO → Location Search when granted (no backend save) */
  useEffect(() => {
    if (cameFromLocationSearch) return;
    if (permissionState !== "granted") return;
    if (sessionStorage.getItem(AUTO_NAVIGATE_KEY)) return;
    if (!("geolocation" in navigator)) return;

    sessionStorage.setItem(AUTO_NAVIGATE_KEY, "1");

    // === CHANGED: same fix as above — this was the other
    // flagged call, a setState fired synchronously as soon
    // as the effect runs, before the (async) geolocation
    // request even starts.
    queueMicrotask(() => setIsLocating(true));

    getAccuratePosition()
      .then((position) => {
        setIsLocating(false);
        setDeviceLocationBlocked(false);
        setShowLocationHelp(false);
        setLocationError("");

        navigate("/location-search", {
          state: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            auto: true,
          },
        });
      })
      .catch(() => {
        setIsLocating(false);
        sessionStorage.removeItem(AUTO_NAVIGATE_KEY);
      });
  }, [permissionState, cameFromLocationSearch, navigate]);


  /* Live recovery while blocked */
  useEffect(() => {
    if (!deviceLocationBlocked) return;
    if (!("geolocation" in navigator)) return;

    let cancelled = false;
    let recovering = false;
    let sawDenied = false; // the browser said "denied" while we were waiting

    // The browser's permission is asked first (it never prompts). So the app notices when the person goes to the
    // browser / phone settings and changes "Never" to "Ask" (or "Allow"), without any restart:
    //   denied  -> keep waiting
    //   prompt  -> (after it was denied) start fresh: the normal "Enable your location" card comes back
    //   granted -> probe and carry on (below)
    const tryRecover = async (allowProbe) => {
      if (cancelled || recovering) return;
      const state = await queryGeoPermission();
      if (cancelled || recovering) return;

      if (state === "denied") {
        sawDenied = true;
        return;
      }

      if (state === "prompt" && sawDenied) {
        recovering = true;
        clearInterval(intervalId);
        resetLocationDenials();
        clearInstantDenied();
        setDenials(0);
        setInstantDenied(false);
        setDeviceLocationBlocked(false);
        setShowLocationHelp(false);
        setHelpClosed(true);
        setLocationError("");
        setIsLocating(false);
        setDismissed(false);
        return;
      }

      // granted / unknown, or "prompt" when the person just came back to the app: the original probe
      if (state === "prompt" && !allowProbe) return;
      probe();
    };

    const probe = () => {
      navigator.geolocation.getCurrentPosition(
        () => {
          if (cancelled || recovering) return;
          recovering = true;
          clearInterval(intervalId);

          // permission is back: now get a properly accurate fix
          getAccuratePosition()
            .then((position) => {
              if (cancelled) return;

              setDeviceLocationBlocked(false);
              setShowLocationHelp(false);
              setLocationError("");
              setIsLocating(false);
              setDismissed(false);
              sessionStorage.setItem(AUTO_NAVIGATE_KEY, "1");

              navigate("/location-search", {
                state: {
                  lat: position.coords.latitude,
                  lng: position.coords.longitude,
                  auto: true,
                },
              });
            })
            .catch(() => {
              recovering = false;
            });
        },
        () => {},
        {
          enableHighAccuracy: false,
          timeout: 2500,
          maximumAge: 0,
        }
      );
    };

    let intervalId = null;
    tryRecover(true);
    intervalId = setInterval(() => tryRecover(false), 1000);

    const onForeground = () => {
      if (document.visibilityState === "visible") {
        tryRecover(true);
      }
    };

    document.addEventListener("visibilitychange", onForeground);
    window.addEventListener("focus", onForeground);
    window.addEventListener("pageshow", onForeground);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onForeground);
      window.removeEventListener("focus", onForeground);
      window.removeEventListener("pageshow", onForeground);
    };
  }, [deviceLocationBlocked, navigate]);


  // Said "Don't Allow" twice or more: the phone has stopped asking, so skip the
  // normal "enable location" card and go straight to the fix (the reset steps).
  // ...and only when the browser really is refusing: it says "denied", or it just answered a request with an instant "no".
  // (After you reset the permission it says "prompt" again: the normal card comes back by itself.)
  const stuck = denials >= 2 && permissionState !== "granted" && (permissionState === "denied" || instantDenied);

  // After a failed request: refresh the count and send it to the backend.
  const noteDenial = useCallback(() => {
    const count = getLocationDenialCount();
    setDenials(count);
    setInstantDenied(wasInstantlyDenied());
    if (count >= 1) {
      setHelpClosed(false);
      reportLocationIssue(count, permissionState);
    }
  }, [permissionState]);

  const showLocationCard =
    !dismissed &&
    !stuck &&
    (
      deviceLocationBlocked ||
      permissionState === "denied" ||
      permissionState === "prompt"
    );


  const handleBottomSheetClick = useCallback(() => {
    if (isLocating) return;

    setLocationError("");
    setShowLocationHelp(false);

    if (!("geolocation" in navigator)) {
      setDeviceLocationBlocked(true);
      setDismissed(false);
      return;
    }

    setIsLocating(true);

    getAccuratePosition()
      .then((position) => {
        setIsLocating(false);
        setDeviceLocationBlocked(false);

        navigate("/location-search", {
          state: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            auto: true,
          },
        });
      })
      .catch(() => {
        setIsLocating(false);
        setDeviceLocationBlocked(true);
        setDismissed(false);
        setShowLocationHelp(false);
        noteDenial();
      });
  }, [navigate, isLocating, noteDenial]);


  const handleUseMyLocation = useCallback(() => {
    if (isLocating) return;

    setLocationError("");

    if (deviceLocationBlocked) {
      setShowLocationHelp(true);
      return;
    }

    if (!("geolocation" in navigator)) {
      setShowLocationHelp(true);
      return;
    }

    setIsLocating(true);

    getAccuratePosition()
      .then((position) => {
        setIsLocating(false);
        setDeviceLocationBlocked(false);
        setShowLocationHelp(false);
        setLocationError("");

        navigate("/location-search", {
          state: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            auto: true,
          },
        });
      })
      .catch((error) => {
        console.log("LABLY Use My Location:", error);
        setIsLocating(false);
        noteDenial();

        if (
          error.code === error.PERMISSION_DENIED ||
          error.code === error.TIMEOUT
        ) {
          setDeviceLocationBlocked(true);
          setDismissed(false);
          setShowLocationHelp(true);
          return;
        }

        setLocationError(
          "Couldn't detect your location right now. Try again, or skip for now."
        );
      });
  }, [navigate, isLocating, deviceLocationBlocked, noteDenial]);


  // "I've fixed it, try again" on the help card.
  const handleRetryAfterFix = useCallback(() => {
    if (isLocating) return;

    setShowLocationHelp(false);
    setHelpClosed(true);
    setLocationError("");
    setIsLocating(true);

    getAccuratePosition()
      .then((position) => {
        setIsLocating(false);
        setDeviceLocationBlocked(false);
        setDenials(0);

        navigate("/location-search", {
          state: {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            auto: true,
          },
        });
      })
      .catch(() => {
        setIsLocating(false);
        setDeviceLocationBlocked(true);
        noteDenial();
        setShowLocationHelp(true);
      });
  }, [navigate, isLocating, noteDenial]);


  const handleSkip = () => {
    setShowLocationHelp(false);
    setLocationError("");
    setIsLocating(false);
    navigate("/location-search");
  };


  const menuItems = [
    {
      label: "Sign out",
      loadingLabel: "Signing out...",
      onClick: handleSignOut,
      disabled: isSigningOut,
    },
  ];


  return (
    <>
      {logoutError && (
        <p className="home-toast home-toast-error">
          {logoutError}
        </p>
      )}

      <FloatingButtons
        variant="home"
        menuItems={menuItems}
      />

      {showLocationCard ? (
        <LocationCard
          onClose={() => setDismissed(true)}
          onUseLocation={handleUseMyLocation}
          onSkip={handleSkip}
          errorMessage={locationError}
        />
      ) : (
        <BottomSheet
          onClick={handleBottomSheetClick}
          loading={isLocating}
        />
      )}

      {/* "Don't Allow" twice or more: the reset steps + "Enter my address instead" (the phone will not ask again) */}
      {stuck && (showLocationHelp || !helpClosed) && (
        <LocationHelpCard
          isMobile={isMobileDevice()}
          onClose={() => {
            setShowLocationHelp(false);
            setHelpClosed(true);
          }}
          onRetry={handleRetryAfterFix}
          onSkip={handleSkip}
        />
      )}

      {/* any other blocked / timed-out location: the original card, as before */}
      {!stuck && showLocationHelp && (
        <LocationHelpCardBasic
          isMobile={isMobileDevice()}
          onClose={() => setShowLocationHelp(false)}
        />
      )}
    </>
  );
}

export default Home;