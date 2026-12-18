import { useEffect, useState } from "react";
import { Phone, PhoneOff, Mic, MicOff } from "lucide-react";
import { useComms } from "./commsContext";
import "./comms.css";

const fmt = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

export default function CallOverlay() {
  const { call, muted, notice, needsAudioTap, connectedAt, accept, decline, cancel, hangup, toggleMute, enableAudio, rejoin, clearNotice, dismissEnded, leadCallUi } =
    useComms();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (!connectedAt) return undefined;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [connectedAt]);

  // The patient's Found screen draws outgoing / connected calls with its own call page.
  // Only "rejoin" still uses this full-screen overlay while the Found screen is open.
  const drawnElsewhere = leadCallUi && call && ["ringing-in", "ringing-out", "connecting", "connected", "reconnecting", "ended"].includes(call.status);
  if (drawnElsewhere) {
    // iPhone / Safari: call audio can need one tap, so that button must stay reachable
    return needsAudioTap ? (
      <button
        type="button"
        className="lc-audiotap"
        style={{ position: "fixed", top: "calc(env(safe-area-inset-top, 0px) + 12px)", left: "50%", transform: "translateX(-50%)", zIndex: 10000 }}
        onClick={enableAudio}
      >
        Tap to turn on call audio
      </button>
    ) : null;
  }

  if (!call) {
    return notice ? (
      <button type="button" className="lc-toast" onClick={clearNotice}>
        {notice}
      </button>
    ) : null;
  }

  const label = {
    "ringing-out": "Ringing…",
    "ringing-in": "Incoming LABLY call",
    connecting: "Connecting…",
    connected: connectedAt ? fmt(Math.max(0, Math.floor((now - connectedAt) / 1000))) : "Connected",
    reconnecting: "Reconnecting…",
    rejoin: "Call in progress",
    ended: call.endText,
  }[call.status];
  const inCall = ["connecting", "connected", "reconnecting"].includes(call.status);

  return (
    <div className={`lc-overlay ${call.status === "ringing-in" ? "lc-incoming" : ""}`} role="dialog" aria-label="Call">
      <div className="lc-top">
        <div className="lc-avatar">{(call.otherName || "?").charAt(0).toUpperCase()}</div>
        {call.status === "ringing-in" && <p className="lc-from">From LABLY</p>}
        <h2 className="lc-name">{call.otherName || "LABLY"}</h2>
        <p className={`lc-status ${call.status === "reconnecting" ? "lc-warn" : ""} ${call.status === "ended" && call.endTone === "bad" ? "lc-bad" : ""}`}>{label}</p>
        {call.provider && <p className="lc-provider">via {call.provider}</p>}
        {needsAudioTap && (
          <button type="button" className="lc-audiotap" onClick={enableAudio}>
            Tap to turn on call audio
          </button>
        )}
      </div>

      <div className="lc-actions">
        {call.status === "ringing-in" && (
          <>
            <div className="lc-act">
              <button type="button" className="lc-btn lc-red" onClick={decline} aria-label="Decline">
                <PhoneOff size={28} />
              </button>
              <span>Decline</span>
            </div>
            <div className="lc-act">
              <button type="button" className="lc-btn lc-green lc-pulse" onClick={accept} aria-label="Answer">
                <Phone size={28} />
              </button>
              <span>Accept</span>
            </div>
          </>
        )}
        {call.status === "ringing-out" && (
          <button type="button" className="lc-btn lc-red" onClick={cancel} aria-label="Cancel call">
            <PhoneOff size={28} />
          </button>
        )}
        {call.status === "ended" && (
          <button type="button" className="lc-btn" onClick={dismissEnded} aria-label="Close">
            <PhoneOff size={26} />
          </button>
        )}
        {call.status === "rejoin" && (
          <>
            <button type="button" className="lc-btn lc-red" onClick={hangup} aria-label="End call">
              <PhoneOff size={28} />
            </button>
            <button type="button" className="lc-btn lc-green" onClick={rejoin} aria-label="Rejoin call">
              <Phone size={28} />
            </button>
          </>
        )}
        {inCall && (
          <>
            <button type="button" className={`lc-btn ${muted ? "lc-on" : ""}`} onClick={toggleMute} aria-label="Mute">
              {muted ? <MicOff size={26} /> : <Mic size={26} />}
            </button>
            <button type="button" className="lc-btn lc-red" onClick={hangup} aria-label="End call">
              <PhoneOff size={28} />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
