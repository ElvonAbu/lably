import { useState } from "react";
import { ChevronRight, X, Phone, MessageCircle } from "lucide-react";

import { useReportHeight } from "../../hooks/UseReportHeight";

import { formatDistance } from "../../utils/formatDistance";
import RequestExtras from "./RequestExtras";

import "./ScientistFoundCard.css";

// Placeholder profile picture, shown when the scientist has no photo (`photoUrl` comes from the booking's scientistSnapshot).
function AvatarPlaceholder() {
  return (
    <svg viewBox="0 0 56 56" aria-hidden="true" className="scientist-found-avatar-fallback">
      <rect width="56" height="56" fill="#EFE5FD" />
      <circle cx="28" cy="22" r="10" fill="#B58AF5" />
      <path d="M8 56c0-11 9-19 20-19s20 8 20 19z" fill="#B58AF5" />
    </svg>
  );
}

function ScientistAvatarPhoto({ photoUrl }) {
  const [failed, setFailed] = useState(false);

  if (!photoUrl || failed) {
    return <AvatarPlaceholder />;
  }

  return (
    <img
      src={photoUrl}
      alt=""
      className="scientist-found-avatar-photo"
      draggable="false"
      onError={() => setFailed(true)}
    />
  );
}

// Dashed line + clock, matching the "Booking Timeline" row in the design.
function TimelineIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M4 4v2M4 11v2M4 18v2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <circle cx="14.5" cy="12" r="7" fill="currentColor" />
      <path
        d="M14.5 8.5V12l2.4 1.6"
        stroke="#fff"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/*
 * Shown once a scientist has accepted the request.
 *
 * `scientist` = { name, etaMins, distanceM, sampleId?, regNo?, photoUrl? } (built by hooks/useLiveRequest.js
 * from the real booking; distanceM keeps updating while the scientist travels)
 *
 * The price is fixed — there is nothing to negotiate on this screen.
 */
function ScientistFoundCard({
  scientist,
  userAddress,
  scientistAddress,
  hasUnreadMessage = false, // true when the scientist sent a message you haven't read
  callActive = false, // a call with the scientist is going on right now
  paymentPending = false, // the booking waits for payment: the scientist has not set off yet
  timelineStatus = "", // current stage, e.g. "Payment"
  timelineBadge = 0, // stage updates since the timeline was last opened
  canAddTest,
  onAddTest,
  note = "",
  onNoteChange,
  tests = [],
  onRemoveTest,
  onContact,
  onMessage,
  onTimeline,
  onCheckout,
  onCancel,
  onHeightChange,
}) {
  const sheetRef = useReportHeight(onHeightChange);

  const eta = scientist?.etaMins;

  return (
    <div className="scientist-found-sheet" ref={sheetRef}>
      <div className="scientist-found-handle" />

      <div className="scientist-found-scroll">
        <div className="scientist-found-top">
          <p className="scientist-found-eyebrow">
            <span className="scientist-found-live" aria-hidden="true" />
            {paymentPending ? "Your scientist is waiting for payment" : "Your scientist is on the way"}
          </p>

          {/* `scientist.etaMins` counts down from the ETA measured at assignment (hooks/useLiveRequest.js) */}
          <h2 className="scientist-found-title" aria-live="polite">
            {paymentPending ? (
              "Waiting for payment"
            ) : eta == null ? (
              "Arriving soon"
            ) : eta <= 1 ? (
              "Arriving now"
            ) : (
              <>
                Arriving in
                <span className="scientist-found-eta">
                  <strong>{eta}</strong> min
                </span>
              </>
            )}
          </h2>

          {scientist?.distanceM != null && (
            <p className="scientist-found-sample">
              {formatDistance(scientist.distanceM)} away
            </p>
          )}

          <div className="scientist-found-ids">
            {scientist?.sampleId && (
              <p className="scientist-found-sample">Sample ID: {scientist.sampleId}</p>
            )}

            {scientist?.regNo && (
              <span className="scientist-found-reg">REG NO: {scientist.regNo}</span>
            )}
          </div>
        </div>

        <div className="scientist-found-person">
          <div className="scientist-found-avatar-wrap">
            <div className="scientist-found-avatar">
              <ScientistAvatarPhoto photoUrl={scientist?.photoUrl} />
            </div>
            <span className="scientist-found-online" aria-hidden="true" />
          </div>

          <div className="scientist-found-person-text">
            <span className="scientist-found-person-name">
              {scientist?.name ? `Sct. ${scientist.name}` : "Your scientist"}
            </span>
            <span className="scientist-found-person-role">Your lab scientist</span>
          </div>

          <div className="scientist-found-person-actions">
            <button
              type="button"
              className={
                callActive
                  ? "scientist-found-round scientist-found-round-live"
                  : "scientist-found-round"
              }
              onClick={onContact}
              aria-label={callActive ? "Return to call" : "Call scientist"}
            >
              <Phone size={19} strokeWidth={2.2} />
            </button>

            <button
              type="button"
              className="scientist-found-round"
              onClick={onMessage}
              aria-label="Send in-app message"
            >
              <MessageCircle size={19} strokeWidth={2.2} />
              {hasUnreadMessage && <span className="scientist-found-unread" />}
            </button>
          </div>
        </div>

        <div className="scientist-found-list">
          <button
            type="button"
            className="scientist-found-row scientist-found-row-primary"
            onClick={onTimeline}
          >
            <span className="scientist-found-row-icon">
              <TimelineIcon />
            </span>
            <span className="scientist-found-row-text">Booking Timeline</span>
            {timelineStatus && (
              <span className="scientist-found-row-status">{timelineStatus}</span>
            )}
            {timelineBadge > 0 && (
              <span key={timelineBadge} className="scientist-found-row-badge">
                {timelineBadge > 9 ? "9+" : timelineBadge}
              </span>
            )}
            <ChevronRight size={16} />
          </button>

        </div>

        <RequestExtras
          canAddTest={canAddTest}
          onAddTest={onAddTest}
          note={note}
          onNoteChange={onNoteChange}
          tests={tests}
          onRemoveTest={onRemoveTest}
        />

        <p className="scientist-found-label">Your current request</p>

        <div className="scientist-found-location">
          <span className="scientist-found-dot scientist-found-dot-user" />
          <span className="scientist-found-location-text">
            {userAddress || "Your location"}
          </span>
        </div>

        {/* the scientist's real street address, laid out exactly like the request above; absent until known */}
        {scientistAddress && (
          <>
            <p className="scientist-found-label">Scientist address</p>

            <div className="scientist-found-location">
              <span className="scientist-found-dot scientist-found-dot-scientist" />
              <span className="scientist-found-location-text">{scientistAddress}</span>
            </div>
          </>
        )}
      </div>

      <div className="scientist-found-footer">
        <button type="button" className="scientist-found-checkout" onClick={onCheckout}>
          Proceed to checkout
        </button>

        <button type="button" className="scientist-found-cancel" onClick={onCancel}>
          Cancel
          <X size={18} />
        </button>
      </div>
    </div>
  );
}

export default ScientistFoundCard;
