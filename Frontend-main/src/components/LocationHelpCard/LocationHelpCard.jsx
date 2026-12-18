import "./LocationHelpCard.css";
import { MapPin } from "lucide-react";
import { useNavigate } from "react-router-dom";

// Shown when location is blocked. Props are unchanged (onClose, isMobile),
// so Home.jsx needs no edits.
//
// Important: on an iPhone, "Don't Allow" inside an INSTALLED web app (PWA) is
// stored by the app itself and does NOT show up as a "Never" switch in Settings.
// The fix that works there is Reset Location & Privacy (confirmed on a real iPhone;
// deleting and reinstalling the app is not needed). Other devices get their normal Settings steps.
function getEnv() {

    const ua =
        typeof navigator !== "undefined"
            ? navigator.userAgent || ""
            : "";

    const isIOS =
        /iPhone|iPad|iPod/i.test(ua) ||
        (
            typeof navigator !== "undefined" &&
            navigator.maxTouchPoints > 1 &&
            /Mac/i.test(navigator.platform)
        );

    const isAndroid = /Android/i.test(ua);

    const isInstalledApp =
        (
            typeof window !== "undefined" &&
            window.matchMedia?.("(display-mode: standalone)")?.matches === true
        ) ||
        (
            typeof navigator !== "undefined" &&
            navigator.standalone === true
        );

    return { isIOS, isAndroid, isInstalledApp };
}

function getContent(isMobile) {

    const { isIOS, isAndroid, isInstalledApp } = getEnv();

    if (isIOS && isInstalledApp) {
        return {
            intro:
                "Your iPhone stopped asking after \u201cDon\u2019t Allow\u201d. For an installed app this isn\u2019t listed in Settings, so reset it like this:",
            steps: [
                "Open the iPhone Settings app",
                "General \u2192 Transfer or Reset iPhone \u2192 Reset",
                "Tap \u201cReset Location & Privacy\u201d",
                "Fully close LABLY: swipe up from the bottom of the screen and pause, then swipe the LABLY card up to remove it",
                "Open LABLY again and tap Allow when asked",
            ],
            note:
                "This resets location and privacy choices for all your apps, not just LABLY. You don\u2019t need to delete or reinstall anything.",
        };
    }

    if (isIOS) {
        return {
            intro: "Location is blocked for this website. Here\u2019s how to turn it back on:",
            steps: [
                "Tap \u201caA\u201d in the address bar \u2192 Website Settings",
                "Set Location to \u201cAllow\u201d",
                "Come back and tap \u201cUse My Location\u201d",
            ],
            note:
                "Still blocked? Settings \u2192 Privacy & Security \u2192 Location Services \u2192 Safari Websites \u2192 While Using the App.",
        };
    }

    if (isAndroid) {
        return {
            intro: "Location is blocked for this app. Here\u2019s how to turn it back on:",
            steps: isInstalledApp
                ? [
                    "Press and hold the LABLY icon \u2192 App info",
                    "Permissions \u2192 Location",
                    "Choose \u201cAllow only while using the app\u201d",
                    "Come back and tap \u201cUse My Location\u201d",
                ]
                : [
                    "Tap the icon left of the address bar \u2192 Permissions",
                    "Set Location to \u201cAllow\u201d",
                    "Come back and tap \u201cUse My Location\u201d",
                ],
            note: null,
        };
    }

    return {
        intro: `Location is blocked for this ${isMobile ? "app" : "browser"}. Here\u2019s how to fix it:`,
        steps: [
            "Click the icon left of the address bar",
            "Change \u201cLocation\u201d from Block to Allow",
            "Come back and tap \u201cUse My Location\u201d",
        ],
        note: null,
    };
}

function LocationHelpCard({ onClose, isMobile, onRetry, onSkip }) {

    const navigate = useNavigate();

    const { intro, steps, note } = getContent(isMobile);

    return (

        <div
            className="location-overlay"
            onClick={onClose}
        >

            <div
                className="location-permission-card location-help-card"
                onClick={(e) => e.stopPropagation()}
            >

                <div className="location-icon">

                    <MapPin size={34} />

                </div>

                <h2 className="location-title">

                    Turn Location Back On

                </h2>

                <p className="location-description">

                    {intro}

                </p>

                <ol className="location-help-steps">

                    {steps.map((step, i) => (

                        <li key={i}>{step}</li>

                    ))}

                </ol>

                {note && (

                    <p className="location-description">

                        {note}

                    </p>

                )}

                <button
                    className="btn-primary"
                    onClick={onRetry || onClose}
                >

                    {onRetry ? "I\u2019ve done it \u2014 try again" : "OK"}

                </button>

                <button
                    className="location-skip-btn"
                    onClick={onSkip || (() => navigate("/location-search"))}
                >

                    Enter my address instead

                </button>

            </div>

        </div>

    );

}

export default LocationHelpCard;
