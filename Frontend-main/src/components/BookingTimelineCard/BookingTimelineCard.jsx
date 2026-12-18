import { useRef } from "react";
import { Check, Info, ChevronRight } from "lucide-react";
import { useSheetDrag } from "../../hooks/UseSheetDrag";
import "./BookingTimelineCard.css";

const ordinal = (n) => {
  const rem100 = n % 100;
  if (rem100 >= 11 && rem100 <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] || "th"}`;
};

// 1783690260000 → { time: "3:44pm", date: "Fri, 10th July, 2026" }
function formatStamp(ms) {
  const d = new Date(ms);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  const ampm = h >= 12 ? "pm" : "am";
  h = h % 12 || 12;

  const weekday = d.toLocaleDateString("en-GB", { weekday: "short" });
  const month = d.toLocaleDateString("en-GB", { month: "long" });

  return {
    time: `${h}:${m}${ampm}`,
    date: `${weekday}, ${ordinal(d.getDate())} ${month}, ${d.getFullYear()}`,
  };
}

const STATUS_TEXT = {
  completed: "Completed",
  current: "In progress",
  pending: "Pending",
};

// the sample code boxes (the original design): shown only once the sample has been collected
function SampleCode({ code }) {
  const digits = String(code || "").padEnd(4, " ").slice(0, 4).split("");

  return (
    <div className="bt-code" aria-label={code ? `Sample code ${code}` : "Sample code not issued yet"}>
      {digits.map((digit, i) => (
        <span key={i} className={digit.trim() ? "bt-code-box" : "bt-code-box bt-code-box-empty"}>
          {digit.trim() || ""}
        </span>
      ))}
    </div>
  );
}

// waiting for payment: said once, under the Payment step
function PaymentNotice() {
  return (
    <div className="bt-code bt-code-notice" role="status">
      <strong>Payment required</strong>
      <span>Pay now so your scientist can start the journey to you.</span>
    </div>
  );
}

/*
 * Booking Timeline overlay.
 *
 * `steps`      = [{ key, label, status: "completed" | "current" | "pending", at }]
 *                (from useBookingProgress — updates live, so this card does too)
 * `etaMins`    = minutes until the scientist arrives (live, from the backend)
 * `sampleCode` = 4-digit code the user gives the scientist once the sample is collected
 */
function BookingTimelineCard({
  paymentPending = false, // the scientist is waiting for payment before they set off
  steps,
  etaMins,
  sampleCode,
  resultReady = false,
  onViewResult,
  onClose,
}) {
  const sheetRef = useRef(null);
  const dragHandlers = useSheetDrag(sheetRef, onClose);

  return (
    <div className="bt-overlay" onClick={() => onClose?.()}>
      <div
        className="bt-sheet"
        ref={sheetRef}
        role="dialog"
        aria-label="Booking timeline"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bt-drag-zone" {...dragHandlers}>
          <div className="bt-handle" />
        </div>

        <div className="bt-body">
          <p className="bt-eyebrow">{paymentPending ? "Next step" : "Estimated time of arrival"}</p>

          {/* etaMins counts down as time passes (hooks/useLiveRequest.js) */}
          <h2 className="bt-eta" aria-live="polite">
            {paymentPending
              ? "Waiting for your payment"
              : etaMins == null
              ? "Calculating…"
              : etaMins <= 1
              ? "Arriving now"
              : (
                <>
                  <strong>{etaMins}</strong> mins
                </>
              )}
          </h2>

          <div className="bt-banner">
            <Info size={18} strokeWidth={2.2} />
            <span>Give the sample code below only when the sample has been collected.</span>
          </div>

          <h3 className="bt-heading">Test timeline</h3>

          <ol className="bt-steps">
            {steps.map((step, index) => {
              const stamp = step.at ? formatStamp(step.at) : null;
              const isLast = index === steps.length - 1;
              const nextDone = !isLast && steps[index + 1].status === "completed";
              const lineActive = step.status === "completed" && (nextDone || steps[index + 1]?.status === "current");

              return (
                <li
                  key={step.key}
                  className={`bt-step bt-step-${step.status}${isLast ? " bt-step-last" : ""}${lineActive ? " bt-line-active" : ""}`}
                >
                  <span className="bt-node" aria-hidden="true">
                    {step.status === "completed" && <Check size={15} strokeWidth={3.2} />}
                    {step.status === "current" && <span className="bt-node-dot" />}
                  </span>

                  <div className="bt-step-main">
                    <div className="bt-step-row">
                      <span className="bt-step-label">{step.label}</span>
                      <span className="bt-step-status">{STATUS_TEXT[step.status]}</span>
                    </div>

                    {stamp && (
                      <p className="bt-step-time">
                        <span className="bt-step-time-dot" />
                        <strong>{stamp.time}</strong>
                        <span>{stamp.date}</span>
                      </p>
                    )}

                    {step.key === "payment" && paymentPending && <PaymentNotice />}
                    {step.key === "sample_code" && step.status === "completed" && sampleCode && <SampleCode code={sampleCode} />}
                  </div>
                </li>
              );
            })}
          </ol>

          {/* TODO(backend): enable once the lab result is ready and open the result page */}
          <button
            type="button"
            className="bt-result"
            disabled={!resultReady}
            onClick={() => onViewResult?.()}
          >
            View result
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

export default BookingTimelineCard;
