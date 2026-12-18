import { useState } from "react";
import { Bell, BellOff, TriangleAlert, BadgeCheck, Navigation, FlaskConical, Moon } from "lucide-react";
import { enablePush, pushPermission } from "../../utils/push";
import "./PushPermissionOverlay.css";

/*
 * Notifications are required, so there is no "skip" here.
 *
 *   ask view      → "Allow notifications" (opens the browser's own prompt)
 *   blocked view  → the browser says no (or notifications were blocked before):
 *                   danger sign, how to turn them back on, and a button that
 *                   checks again
 *
 * onDone() runs once notifications are allowed (or can't be used on this device).
 */
function PushPermissionOverlay({ onDone, needsInstall = false }) {
  const [view, setView] = useState(() => (!needsInstall && pushPermission() === "denied" ? "blocked" : "ask"));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [shakeKey, setShakeKey] = useState(0);

  const allow = async () => {
    if (busy) return;
    setBusy(true);
    setMessage("");
    const result = await enablePush();
    setBusy(false);

    if (result === "granted" || result === "unsupported") {
      onDone?.(result);
    } else if (result === "denied") {
      setView("blocked");
    } else {
      // the prompt was closed without an answer
      setMessage("Tap “Allow” on your browser's prompt to continue.");
      setShakeKey((k) => k + 1);
    }
  };

  // after they change the setting in the browser
  const checkAgain = async () => {
    if (busy) return;
    const current = pushPermission();

    if (current === "granted") {
      setBusy(true);
      await enablePush(); // permission is already granted, this just subscribes the device
      setBusy(false);
      onDone?.("granted");
    } else if (current === "default") {
      setMessage("");
      setView("ask");
    } else {
      setMessage("Still blocked. Turn notifications on in your browser settings, then try again.");
      setShakeKey((k) => k + 1);
    }
  };

  return (
    <div className="push-overlay" role="dialog" aria-modal="true" aria-label="Notifications">
      {view === "ask" ? (
        <div className="push-card" key="ask">
          <div className="push-icon">
            <Bell size={32} className="push-bell" />
          </div>

          <h2 className="push-title">Stay in the loop</h2>

          <p className="push-text">
            {needsInstall
              ? "On iPhone, alerts come from the LABLY app on your Home Screen. Tap the Share button, choose Add to Home Screen, then open LABLY from there and allow notifications."
              : "LABLY needs notifications to tell you the moment a scientist accepts your request, is on the way, or your results are ready."}
          </p>

          <ul className="push-perks">
            <li>
              <span><BadgeCheck size={15} /></span> Scientist found
            </li>
            <li>
              <span><Navigation size={15} /></span> On the way
            </li>
            <li>
              <span><FlaskConical size={15} /></span> Results ready
            </li>
            <li>
              <span><Moon size={15} /></span> Switch off Do Not Disturb / Focus so alerts reach you
            </li>
          </ul>

          <button type="button" className="push-primary" onClick={needsInstall ? () => onDone?.("unsupported") : allow} disabled={busy}>
            {needsInstall ? "Got it" : busy ? "Waiting for your browser…" : "Allow notifications"}
          </button>

          {message && (
            <p key={shakeKey} className="push-message" role="alert">
              {message}
            </p>
          )}
        </div>
      ) : (
        <div className="push-card push-card-warning" key="blocked" role="alertdialog">
          <div className="push-icon push-icon-danger">
            <TriangleAlert size={32} />
          </div>

          <h2 className="push-title">Notifications are blocked</h2>

          <p className="push-text">
            LABLY can't keep you updated while they're off, and you could miss your scientist or your
            results. Turn them on to continue.
          </p>

          <p className="push-hint">
            <BellOff size={15} />
            <span>
              Tap the lock icon next to the address, open <strong>Notifications</strong> and choose{" "}
              <strong>Allow</strong>. If you can't see it, open your browser's site settings for this page.
            </span>
          </p>

          <button type="button" className="push-primary" onClick={checkAgain} disabled={busy}>
            {busy ? "Checking…" : "I've turned them on"}
          </button>

          {message && (
            <p key={shakeKey} className="push-message" role="alert">
              {message}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default PushPermissionOverlay;
