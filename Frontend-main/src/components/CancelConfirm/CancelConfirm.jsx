import "./CancelConfirm.css";

/*
 * "Are you sure?" before a booking is cancelled. The big button KEEPS the booking
 * (the safe choice is the easy one); cancelling is the small quiet text under it.
 */
export default function CancelConfirm({ onKeep, onCancel }) {
  return (
    <div className="cc-overlay" role="alertdialog" aria-modal="true" aria-label="Cancel booking?" onClick={onKeep}>
      <div className="cc-card" onClick={(e) => e.stopPropagation()}>
        <h2 className="cc-title">Cancel this booking?</h2>
        <p className="cc-text">Your scientist will be told and you'll need to book again.</p>

        <button type="button" className="cc-keep" onClick={onKeep} autoFocus>
          No, keep my booking
        </button>
        <button type="button" className="cc-cancel" onClick={onCancel}>
          Yes, cancel
        </button>
      </div>
    </div>
  );
}
