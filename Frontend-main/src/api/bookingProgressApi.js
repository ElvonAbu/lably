import { apiClient } from "./apiClient";

// Booking timeline (backend routes/bookingProgress.js)
export const getBookingProgress = (jobId) => apiClient(`/booking-progress/${jobId}`);
// step: "sample_code" | "hub"  (the matched scientist only)
export const advanceBookingStep = (jobId, step) => apiClient(`/booking-progress/${jobId}/${step}`, { method: "POST" });
// the scientist's live position while on the way
export const sendScientistLocation = (jobId, latitude, longitude) =>
  apiClient(`/booking-progress/${jobId}/location`, { method: "POST", body: JSON.stringify({ latitude, longitude }) });
