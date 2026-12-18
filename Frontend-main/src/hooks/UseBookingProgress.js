import { useCallback, useEffect, useRef, useState } from "react";

/*
 * Tracks which stage of the booking the user is at. The Booking Timeline card,
 * the number on the test tube button and the status text on the found screen
 * all read from this one place, so they always agree.
 *
 * The stages now come from the server: LocationSearch calls `applyUpdate` with
 * `live.progress` (job.progressView from the "job_update" socket event and from
 * GET /testrequest/:id). The scientist moves it forward with
 * POST /booking-progress/:jobId/sample_code and /hub. Shape:
 *
 *   applyUpdate({
 *     done: { booked: "2026-07-10T15:44:00Z", assigned: "...", payment: "..." },
 *     sampleCode: "8522",     // when the sample code has been issued
 *   });
 *
 * `done` lists every stage that is complete, with its ISO time. A stage that
 * is missing counts as not done yet. Keys are in BOOKING_STEPS below.
 *
 * In `npm run dev` a mock moves the booking forward on its own (payment →
 * sample code → hub → thank you) so the UI can be tested. It never runs in a
 * production build. Turn it off with VITE_MOCK_BOOKING_PROGRESS=false.
 */

export const BOOKING_STEPS = [
  { key: "booked", label: "Test Booked" },
  { key: "assigned", label: "Scientist assigned" },
  { key: "payment", label: "Payment" },
  { key: "sample_code", label: "Sample code" },
  { key: "hub", label: "Delivered to the hub" },
  { key: "thank_you", label: "Thank You" },
];

const MOCK_ENABLED =
  import.meta.env.DEV &&
  import.meta.env.VITE_MOCK_BOOKING_PROGRESS !== "false";

// seconds after the scientist is found
const MOCK_SCHEDULE = [
  { key: "payment", after: 10 },
  { key: "sample_code", after: 20, sampleCode: "8522" },
  { key: "hub", after: 30 },
  { key: "thank_you", after: 40 },
];

const toMs = (value) => {
  const ms = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(ms) ? ms : Date.now();
};

/**
 * @param active   a booking request is open
 * @param matched  a scientist has accepted it
 * @param viewing  the timeline card is open right now (clears the number)
 */
export function useBookingProgress({ active, matched, viewing }) {
  const [done, setDone] = useState({});
  const [sampleCode, setSampleCode] = useState(null);
  const [seenCount, setSeenCount] = useState(0);
  const fromServerRef = useRef(false); // true once the backend has sent real progress

  const applyUpdate = useCallback((update = {}) => {
    fromServerRef.current = true; // real data: the dev mock must not add made-up stages on top
    if (update.done) {
      const next = {};
      Object.entries(update.done).forEach(([key, at]) => {
        next[key] = toMs(at);
      });
      setDone(next);
    }
    if ("sampleCode" in update) setSampleCode(update.sampleCode || null);
  }, []);

  // request opened → "Test Booked"; request closed → start over
  useEffect(() => {
    if (!active) {
      setDone({});
      setSampleCode(null);
      setSeenCount(0);
      fromServerRef.current = false;
      return;
    }
    setDone((prev) => (prev.booked ? prev : { ...prev, booked: Date.now() }));
  }, [active]);

  // scientist accepted → "Scientist assigned"
  useEffect(() => {
    if (!active || !matched) return;
    setDone((prev) => (prev.assigned ? prev : { ...prev, assigned: Date.now() }));
  }, [active, matched]);

  // dev-only mock for the remaining stages
  const matchedRef = useRef(matched);
  matchedRef.current = matched;
  useEffect(() => {
    if (!MOCK_ENABLED || !active || !matched) return undefined;

    const timers = MOCK_SCHEDULE.map((step) =>
      setTimeout(() => {
        if (fromServerRef.current) return;
        setDone((prev) => ({ ...prev, [step.key]: Date.now() }));
        if (step.sampleCode) setSampleCode(step.sampleCode);
      }, step.after * 1000)
    );

    return () => timers.forEach(clearTimeout);
  }, [active, matched]);

  const completedCount = BOOKING_STEPS.filter((s) => done[s.key]).length;

  // The number on the test tube: stages that finished since the user last
  // looked at the timeline. Opening the timeline clears it.
  useEffect(() => {
    if (viewing) setSeenCount(completedCount);
  }, [viewing, completedCount]);

  const unseen = viewing ? 0 : Math.max(0, completedCount - seenCount);

  let currentFound = false;
  const steps = BOOKING_STEPS.map((step) => {
    if (done[step.key]) {
      return { ...step, status: "completed", at: done[step.key] };
    }
    if (!currentFound) {
      currentFound = true;
      return { ...step, status: "current", at: null };
    }
    return { ...step, status: "pending", at: null };
  });

  const current = steps.find((s) => s.status === "current") || null;

  return {
    steps,
    currentLabel: current ? current.label : "Completed",
    completedCount,
    unseen,
    sampleCode,
    allDone: completedCount === BOOKING_STEPS.length,
    applyUpdate,
  };
}
