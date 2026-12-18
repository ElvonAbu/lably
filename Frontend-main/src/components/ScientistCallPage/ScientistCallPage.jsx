import { X, Mic, MicOff, Volume2, Phone, PhoneOff, MessageCircle } from "lucide-react";
import ScientistAvatar from "../ScientistAvatar/ScientistAvatar";
import { formatCallTime } from "../../hooks/UseScientistCall";
import "./ScientistCallPage.css";

const STATUS_TEXT = {
  idle: "Ready to call",
  incoming: "is calling you…",
  ringing: "Ringing…",
  ended: "Call ended",
};

/*
 * Full-screen in-app call page.
 *
 * The X only closes this page — the call keeps going (a green "In call" bar
 * stays on the map to come back to it). Only the red button ends the call.
 */
export function CallPage({ scientist, call, onMessage, onClose }) {
  const { status, muted, speaker, seconds, start, end, toggleMute, toggleSpeaker, canSwitchSpeaker, accept, decline } = call;
  const name = scientist?.name ? `Sct. ${scientist.name}` : "Your scientist";
  const live = status === "ringing" || status === "connected";

  return (
    <div className="call-page" role="dialog" aria-label={`Call with ${name}`}>
      <div className="call-shell">
        <button type="button" className="call-close" onClick={onClose} aria-label="Close call page">
          <X size={20} strokeWidth={2.4} />
        </button>

        <div className="call-top">
          <div className={`call-avatar-wrap${status === "ringing" ? " call-ringing" : ""}${status === "connected" ? " call-connected" : ""}`}>
            <span className="call-ring call-ring-1" />
            <span className="call-ring call-ring-2" />
            <span className="call-ring call-ring-3" />
            <div className="call-avatar">
              <ScientistAvatar photoUrl={scientist?.photoUrl} className="call-avatar-img" />
            </div>
          </div>

          <h1 className="call-name">{name}</h1>
          <p className="call-status" aria-live="polite">
            {status === "connected" ? formatCallTime(seconds) : STATUS_TEXT[status]}
          </p>
          <p className="call-role">Your lab scientist</p>
        </div>

        {status === "incoming" ? (
          <div className="call-controls">
            <div className="call-row" style={{ justifyContent: "space-around" }}>
              <div className="call-ctl">
                <button type="button" className="call-btn call-btn-end" onClick={decline} aria-label="Decline call">
                  <PhoneOff size={28} />
                </button>
                <span>Decline</span>
              </div>
              <div className="call-ctl">
                <button type="button" className="call-btn call-btn-start" onClick={accept} aria-label="Answer call">
                  <Phone size={28} />
                </button>
                <span>Answer</span>
              </div>
            </div>
          </div>
        ) : (
        <div className="call-controls">
          <div className="call-row">
            <div className="call-ctl">
              <button
                type="button"
                className={muted ? "call-btn call-btn-on" : "call-btn"}
                onClick={toggleMute}
                disabled={!live}
                aria-pressed={muted}
                aria-label={muted ? "Unmute" : "Mute"}
              >
                {muted ? <MicOff size={24} /> : <Mic size={24} />}
              </button>
              <span>{muted ? "Unmute" : "Mute"}</span>
            </div>

            {/* only where the browser can really switch the audio output (not on iPhone) */}
            {canSwitchSpeaker && (
              <div className="call-ctl">
                <button
                  type="button"
                  className={speaker ? "call-btn call-btn-on" : "call-btn"}
                  onClick={toggleSpeaker}
                  disabled={!live}
                  aria-pressed={speaker}
                  aria-label="Speaker"
                >
                  <Volume2 size={24} />
                </button>
                <span>Speaker</span>
              </div>
            )}

            <div className="call-ctl">
              <button type="button" className="call-btn" onClick={onMessage} aria-label="Message scientist">
                <MessageCircle size={24} />
              </button>
              <span>Message</span>
            </div>
          </div>

          <div className="call-ctl call-ctl-main">
            {live ? (
              <button type="button" className="call-btn call-btn-end" onClick={end} aria-label="End call">
                <PhoneOff size={28} />
              </button>
            ) : (
              <button
                type="button"
                className="call-btn call-btn-start"
                onClick={start}
                disabled={status === "ended"}
                aria-label="Call scientist"
              >
                <Phone size={28} />
              </button>
            )}
            <span>{live ? "End call" : status === "ended" ? "Call ended" : "Call"}</span>
          </div>
        </div>
        )}
      </div>
    </div>
  );
}

// Shown on the map while a call is going but its page is closed.
export function OngoingCallBar({ call, onOpen }) {
  if (!call.inCall) return null;

  return (
    <button type="button" className="call-bar" onClick={onOpen}>
      <span className="call-bar-dot" />
      <Phone size={15} />
      {call.status === "connected" ? `In call · ${formatCallTime(call.seconds)}` : "Calling…"}
      <span className="call-bar-return">Tap to return</span>
    </button>
  );
}

export default CallPage;
