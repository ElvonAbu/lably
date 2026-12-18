import { useState } from "react";
import PushPermissionOverlay from "../PushPermissionOverlay/PushPermissionOverlay";
import InstallApp from "../../pages/InstallApp";
import { pushPermission } from "../../utils/push";

/*
 * First-run setup shown right after the user logs in, before the app opens:
 *   1. install the app       (InstallApp)
 *   2. allow notifications   (PushPermissionOverlay)
 * This runs after every login (signing out clears it), and only once per
 * session after that. A step is skipped when it doesn't apply: the install page
 * when the app is already installed, notifications when already allowed.
 * Notifications are required: the user can't carry on until they allow them
 * (unless this browser can't do notifications at all).
 */

export const SETUP_SESSION_KEY = "lably_setup_done";
const SESSION_KEY = SETUP_SESSION_KEY;

// storage can throw (private mode, blocked cookies), so every use is guarded
const read = (store, key) => {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
};
const write = (store, key, value) => {
  try {
    store.setItem(key, value);
  } catch {
    /* ignore */
  }
};

const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches ||
  window.navigator.standalone === true;

// "default" = not asked yet, "denied" = blocked (they must turn it back on).
// "granted" and "unsupported" need nothing.
// iPhone / iPad in a Safari tab: notifications only work for the installed app, so the card still shows,
// explaining how to get them (Add to Home Screen) instead of a button that cannot work
const isIosBrowser = () =>
  (/iPhone|iPad|iPod/i.test(navigator.userAgent || "") || (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.platform || ""))) && !isStandalone();

const shouldAskPush = () => {
  if (isIosBrowser()) return true;
  const permission = pushPermission();
  return permission === "default" || permission === "denied";
};

const shouldShowInstall = () => !isStandalone();

// After sign-in, on every device:
//   1. in a browser tab: the install / "open the app" screen, on EVERY visit
//   2. the "Stay in the loop" notifications screen whenever notifications are not allowed yet, once per
//      session (so a page reload does not ask again). It is the only place that asks: no blue button.
const PUSH_ASKED_KEY = "lably_push_asked";
const pushDue = () => shouldAskPush() && !read(sessionStorage, PUSH_ASKED_KEY);

function firstStep() {
  if (shouldShowInstall()) return "install";
  return pushDue() ? "push" : "done";
}

function SetupGate({ children }) {
  const [step, setStep] = useState(firstStep);

  const finish = () => {
    write(sessionStorage, PUSH_ASKED_KEY, "1");
    setStep("done");
  };

  const afterInstall = () => {
    if (pushDue()) setStep("push");
    else finish();
  };

  if (step === "push") {
    return <PushPermissionOverlay onDone={finish} needsInstall={isIosBrowser()} />;
  }

  if (step === "install") {
    return (
      <InstallApp
        onContinue={() => {
          afterInstall();
        }}
      />
    );
  }

  return children;
}

export default SetupGate;
