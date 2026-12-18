import "./BookingWhoCard.css";
import { withArtReady } from "../../hooks/useImagesReady";
import BookingWhoSvg from "../../assets/svg/booking_who.svg";

function BookingWhoCard({ onNext, onClose, loading = false, error = "" }) {

    return (
        <div className="booking-who-overlay" onClick={onClose}>
            <div
                className="booking-who-card"
                onClick={(e) => e.stopPropagation()}
            >
                <img src={BookingWhoSvg} alt="" className="booking-who-illustration" />

                <h2 className="booking-who-title">Who are you booking for?</h2>

                <p className="booking-who-description">
                    Select who will be having the tests. You can book for
                    yourself or someone else.
                </p>

                <button
                    type="button"
                    className="btn-primary"
                    onClick={() => onNext("myself")}
                    disabled={loading}
                >
                    {loading ? "Checking your details\u2026" : "Myself"}
                </button>

                {error && (
                    <p className="booking-who-description" role="alert">
                        {error}
                    </p>
                )}

                <button
                    type="button"
                    className="booking-who-secondary-btn"
                    onClick={() => onNext("someone")}
                    disabled={loading}
                >
                    Someone Else
                </button>
            </div>
        </div>
    );
}

export default withArtReady(BookingWhoCard, [BookingWhoSvg]);