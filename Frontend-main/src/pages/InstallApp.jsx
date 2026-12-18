import { useEffect, useMemo, useState } from "react";
import {
  X,
  Download,
  Check,
  Clock,
  ExternalLink,
  Zap,
  Bell,
  Store,
  Feather,
  Share,
  SquarePlus,
  MoreVertical,
  Smartphone,
  Laptop,
  TriangleAlert,
  MonitorDown,
  Ellipsis,
} from "lucide-react";
import { LablyLogo, AppleLogo, AndroidLogo } from "./BrandIcons";
import { detectPlatform, OS_LABEL, BROWSER_LABEL } from "../utils/platform";
import "./InstallApp.css";

/*
 * "Install the app" page (add to home screen / PWA install).
 *
 * Shown by SetupGate after login. It detects the user's device, operating
 * system and browser, so the "Recommended" tag and the instructions fit them.
 * `onContinue` runs when they carry on in the browser instead of installing.
 */

const BENEFITS = [
  { icon: Zap, title: "Faster", text: "Opens in one tap from your home screen or desktop." },
  { icon: Bell, title: "Never miss an update", text: "Instant alerts when your scientist is on the way." },
  { icon: Store, title: "No app store", text: "Installs straight from your browser in seconds." },
  { icon: Feather, title: "Light on your device", text: "Takes far less space than a normal app." },
];

const IOS_STEPS = [
  { text: <>Open this page in <strong>Safari</strong> (not Chrome).</> },
  { text: <>Tap the <strong>Share</strong> button at the bottom.</>, icon: Share },
  { text: <>Scroll and tap <strong>"Add to Home Screen"</strong>.</>, icon: SquarePlus },
  { text: <>Tap <strong>Add</strong>. The LABLY icon appears on your home screen.</> },
];

const ANDROID_STEPS = [
  { text: <>Tap the browser menu <MoreVertical size={14} className="xi-inline-icon" /> at the top.</> },
  { text: <>Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</> },
  { text: <>Tap <strong>Install</strong>. The LABLY icon appears on your home screen.</> },
];

// Laptop steps depend on the browser (and on the Mac, Safari works differently)
function laptopSteps({ os, browser }) {
  if (browser === "safari" && os === "mac") {
    return {
      steps: [
        { text: <>Click <strong>File</strong> in the menu bar (or the <strong>Share</strong> button).</>, icon: Share },
        { text: <>Choose <strong>Add to Dock</strong>.</>, icon: SquarePlus },
        { text: <>Click <strong>Add</strong>. LABLY opens in its own window from your Dock.</> },
      ],
      note: "Needs macOS Sonoma or newer. On older Macs, use Chrome or Edge.",
    };
  }

  if (browser === "edge") {
    return {
      steps: [
        { text: <>Click the menu <Ellipsis size={14} className="xi-inline-icon" /> at the top right.</> },
        { text: <>Choose <strong>Apps</strong>, then <strong>Install this site as an app</strong>.</> },
        { text: <>Click <strong>Install</strong>. LABLY opens in its own window.</> },
      ],
    };
  }

  if (browser === "firefox") {
    return {
      steps: [
        { text: <>Firefox on laptops can't install web apps yet.</> },
        { text: <>Open this page in <strong>Chrome</strong> or <strong>Edge</strong> to install LABLY.</> },
        { text: <>Or choose <strong>Open in browser</strong> to carry on here.</> },
      ],
    };
  }

  // Chrome, Brave, Opera and anything else built on Chrome
  return {
    steps: [
      { text: <>Look at the right end of the address bar.</> },
      { text: <>Click the <strong>install</strong> icon <MonitorDown size={15} className="xi-inline-icon" />.</> },
      { text: <>Click <strong>Install</strong>. LABLY opens in its own window.</> },
    ],
    note: "No icon? Open the menu, then Cast, save and share, then Install page as app.",
  };
}

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  window.navigator.standalone === true;

function Sheet({ title, onClose, children, footer = "Got it" }) {
  return (
    <div className="xi-sheet-overlay" onClick={onClose}>
      <div
        className="xi-sheet"
        role="dialog"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        <span className="xi-sheet-handle" aria-hidden="true" />
        <h2 className="xi-sheet-title">{title}</h2>
        {children}
        <button type="button" className="xi-sheet-btn" onClick={onClose}>
          {footer}
        </button>
      </div>
    </div>
  );
}

function Steps({ steps }) {
  return (
    <ol className="xi-steps">
      {steps.map((step, i) => (
        <li key={i}>
          <span className="xi-step-n">{i + 1}</span>
          <span className="xi-step-text">{step.text}</span>
          {step.icon && <step.icon size={18} className="xi-step-icon" />}
        </li>
      ))}
    </ol>
  );
}

function InstallApp({
  appName = "LABLY",
  onContinue,
  // preview helpers (leave unset in the app)
  initialSheet = null,
  platformOverride = null,
}) {
  const platform = useMemo(() => platformOverride || detectPlatform(), [platformOverride]);
  const { os, browser, device } = platform;

  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [installed, setInstalled] = useState(() => isStandalone());
  const [sheet, setSheet] = useState(initialSheet); // null | "why" | "ios" | "android" | "laptop" | "web"

  // Chrome / Edge (Android and laptops) tell us when the app can be installed.
  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  // Android + laptop: use the browser's own install prompt when it offers one,
  // otherwise show the manual steps.
  const installWith = async (fallbackSheet) => {
    // the prompt only belongs to the device the user is really on
    if (!deferredPrompt || device !== (fallbackSheet === "android" ? "android" : "laptop")) {
      setSheet(fallbackSheet);
      return;
    }
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") setInstalled(true);
    setDeferredPrompt(null);
  };

  // closing the page and "Open in browser" both skip installing: warn first
  const askToLeave = () => setSheet("web");

  const laptop = laptopSteps(platform);
  const laptopName = OS_LABEL[os === "ios" || os === "android" ? "other" : os];

  return (
    <div className="xi-page">
      <div className="xi-shell">
        <header className="xi-header">
          <button type="button" className="xi-close" onClick={askToLeave} aria-label="Close">
            <X size={22} strokeWidth={2.4} />
          </button>
        </header>

        {/* logo + its text, inside the bordered card */}
        <section className="xi-brand">
          <LablyLogo className="xi-logo" />
          <p className="xi-tagline">
            Install the <strong>{appName}</strong> app on your phone or laptop: full-screen, fast,
            one click away.
          </p>
          <span className="xi-time">
            <Clock size={14} /> It takes about 5 seconds
          </span>
        </section>

        <div className="xi-main">
          {installed ? (
            <div className="xi-installed" role="status">
              <span className="xi-installed-icon">
                <Check size={22} strokeWidth={3} />
              </span>
              <div>
                <strong>{appName} is installed</strong>
                <p>Open it from your home screen or desktop.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="xi-option">
                <span className="xi-badge">Recommended</span>
                <button type="button" className="xi-option-btn" onClick={() => installWith("android")}>
                  <span className="xi-option-icon">
                    <AndroidLogo size={26} />
                  </span>
                  <span className="xi-option-text">
                    <small>Download for</small>
                    <strong>Android</strong>
                  </span>
                  <Download size={22} className="xi-option-end" />
                </button>
              </div>

              <div className="xi-option xi-option-2">
                <span className="xi-badge">Recommended</span>
                <button type="button" className="xi-option-btn" onClick={() => setSheet("ios")}>
                  <span className="xi-option-icon">
                    <AppleLogo size={26} />
                  </span>
                  <span className="xi-option-text">
                    <small>Download for</small>
                    <strong>iPhone</strong>
                  </span>
                  <Download size={22} className="xi-option-end" />
                </button>
              </div>

              <div className="xi-option xi-option-3">
                <span className="xi-badge">Recommended</span>
                <button type="button" className="xi-option-btn" onClick={() => installWith("laptop")}>
                  <span className="xi-option-icon">
                    <Laptop size={26} />
                  </span>
                  <span className="xi-option-text">
                    <small>Download for</small>
                    <strong>Laptop</strong>
                    {device === "laptop" && (
                      <em className="xi-detected">
                        {laptopName} · {BROWSER_LABEL[browser]}
                      </em>
                    )}
                  </span>
                  <Download size={22} className="xi-option-end" />
                </button>
              </div>
            </>
          )}

          <div className="xi-links">
            <button type="button" className="xi-link" onClick={() => setSheet("why")}>
              Why is this recommended?
            </button>
            <span className="xi-links-dot" aria-hidden="true" />
            <button type="button" className="xi-link xi-link-browser" onClick={askToLeave}>
              Open in browser <ExternalLink size={14} />
            </button>
          </div>

          <ul className="xi-perks">
            <li>No app store required</li>
            <li>Opens full-screen</li>
            <li>Free</li>
          </ul>
        </div>
      </div>

      {sheet === "why" && (
        <Sheet title={`Why install ${appName}?`} onClose={() => setSheet(null)}>
          <ul className="xi-benefits">
            {BENEFITS.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <span className="xi-benefit-icon">
                  <Icon size={20} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      {sheet === "ios" && (
        <Sheet title="Add LABLY to your iPhone" onClose={() => setSheet(null)}>
          <p className="xi-sheet-sub">
            <Smartphone size={15} /> Takes about 5 seconds, no app store needed.
          </p>
          <Steps steps={IOS_STEPS} />
        </Sheet>
      )}

      {sheet === "android" && (
        <Sheet title="Install LABLY on Android" onClose={() => setSheet(null)}>
          <p className="xi-sheet-sub">
            <Smartphone size={15} /> Takes about 5 seconds, no app store needed.
          </p>
          <Steps steps={ANDROID_STEPS} />
        </Sheet>
      )}

      {sheet === "laptop" && (
        <Sheet
          title={
            device === "laptop"
              ? `Install LABLY on ${os === "chromeos" ? "your Chromebook" : laptopName}`
              : "Install LABLY on your laptop"
          }
          onClose={() => setSheet(null)}
        >
          <p className="xi-sheet-sub">
            <Laptop size={15} />
            {device === "laptop"
              ? ` Steps for ${BROWSER_LABEL[browser]} on ${laptopName}.`
              : " Open this page on your laptop in Chrome or Edge, then:"}
          </p>
          <Steps steps={laptop.steps} />
          {laptop.note && <p className="xi-sheet-note">{laptop.note}</p>}
        </Sheet>
      )}

      {sheet === "web" && (
        <div className="xi-sheet-overlay xi-warn-overlay" onClick={() => setSheet(null)}>
          <div
            className="xi-warn"
            role="alertdialog"
            aria-label="Continue on the web?"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="xi-warn-icon">
              <TriangleAlert size={30} />
            </span>
            <h2>Use the web version instead?</h2>
            <p>
              You can still use LABLY in your browser, but it's not the full experience. There's
              no icon to open it quickly, and updates about your scientist and results may be late
              or missed.
            </p>
            <button type="button" className="xi-sheet-btn xi-warn-install" onClick={() => setSheet(null)}>
              Install the app
            </button>
            <button type="button" className="xi-warn-continue" onClick={() => onContinue?.()}>
              Continue on web anyway
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default InstallApp;
