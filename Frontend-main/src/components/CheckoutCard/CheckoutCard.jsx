import "./CheckoutCard.css";
import { X } from "lucide-react";

/*
 * TODO(checkout): PLACEHOLDER. The real checkout (payment, price summary, confirm) has not been built yet.
 * Replace this card with the real thing. Two ways:
 *   - a route (`/checkout`): LocationSearch keeps the live booking only in its own state, so the booking
 *     must first be restorable after the page is left (e.g. load the open request with listMyTestRequests), or
 *   - keep it as a screen on top of LocationSearch like this one (nothing is lost).
 * The number on the test-tube button is the number of tests listed here.
 */
export default function CheckoutCard({ tests = [], onClose }) {
  return (
    <div className="checkout-overlay" role="dialog" aria-label="Checkout" onClick={onClose}>
      <div className="checkout-card" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="checkout-close" onClick={onClose} aria-label="Close checkout">
          <X size={20} strokeWidth={2.4} />
        </button>

        <h2 className="checkout-title">Checkout</h2>
        <p className="checkout-sub">
          {tests.length} {tests.length === 1 ? "test" : "tests"} in your checkout
        </p>

        <ul className="checkout-list">
          {tests.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>

        <p className="checkout-todo">Payment is coming soon.</p>
      </div>
    </div>
  );
}
