import { useEffect, useMemo, useState } from "react";
import { useJobRealtime } from "./useJobRealtime";
import { useNearbyScientists } from "./useNearbyScientists";
import { attachmentUrl } from "../api/commsApi";

/**
 * hooks/useLiveRequest.js  (NEW)
 * One place that turns the REAL backend state of a booking into what the
 * request screen needs. Replaces the dev placeholders UseSimulatedRiders /
 * UseScientistMatch.
 *
 *   phase        "searching" | "found" | "not-found"   (from the job's Status)
 *   notifiedCount, secondsLeft                         (server-driven 48 s search)
 *   riders                                             (live nearby scientists)
 *   scientist    profile for ScientistFoundCard (name, etaMins, distanceM)
 *   scientistPosition  live position of the scientist who accepted
 */
const ARRIVED_M = 60; // closer than this = "Arriving now"
function haversineM(lat1, lng1, lat2, lng2) {
  if ([lat1, lng1, lat2, lng2].some((v) => v == null || !Number.isFinite(Number(v)))) return null;
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function useLiveRequest({ bookingId, active }) {
  const { job: rawJob, notifiedCount, secondsLeft } = useJobRealtime(
    active ? bookingId : null
  );

  // useJobRealtime keeps the last job until the next one loads: only trust a
  // job that belongs to THIS booking.
  const job =
    rawJob && bookingId && String(rawJob._id) === String(bookingId) ? rawJob : null;

  const jobStatus = job?.Status ?? null;
  const phase =
    jobStatus === "Matched" || jobStatus === "Approved"
      ? "found"
      : jobStatus === "NoCoverage"
      ? "not-found"
      : "searching";

  const { riders, assigned, radiusM } = useNearbyScientists({
    jobId: bookingId,
    active: Boolean(active) && phase !== "not-found",
  });

  const snapshot = job?.scientistSnapshot;

  // the clock for the ETA countdown
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (phase !== "found") return undefined;
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, [phase]);

  // The booking waits for payment (backend progressView: paymentRequired and no payment yet)
  const pv = job?.progressView;
  const paymentPending = Boolean(phase === "found" && pv?.paymentRequired && !pv?.done?.payment);

  // Live distance: where the scientist is NOW (updates every few seconds) against where they started.
  // Straight-line distance x the road/straight ratio measured at assignment x the minutes per km at assignment.
  const liveEta = (() => {
    if (!snapshot || assigned?.distanceM == null) return null;
    const roadKm = snapshot.distanceToPatientKm;
    const startM = job?.location ? haversineM(snapshot.latitude, snapshot.longitude, job.location.lat, job.location.lng) : null;
    if (assigned.distanceM <= ARRIVED_M) return 0; // there
    if (!(roadKm > 0) || !(snapshot.etaToPatientMin > 0) || !(startM > 50)) return null;
    const ratio = Math.min(3, Math.max(1, (roadKm * 1000) / startM));
    return Math.max(1, Math.round(((assigned.distanceM * ratio) / 1000) * (snapshot.etaToPatientMin / roadKm)));
  })();

  const scientist = useMemo(() => {
    if (phase !== "found" || !snapshot) return null;

    const km = snapshot.distanceToPatientKm;
    return {
      id: job?.scientistId ? String(job.scientistId) : null,
      name: snapshot.displayName,
      photoUrl: snapshot.photoUrl ? attachmentUrl(snapshot.photoUrl) : null,
      // street address of where the scientist was when they accepted (backend services/reverseGeocode.js)
      address: snapshot.address || null,
      // minutes until the scientist arrives: from their real position while it is updating, else counted down from
      // the ETA measured at assignment. 0 = there ("Arriving now").
      etaMins:
        liveEta != null
          ? liveEta
          : snapshot.etaToPatientMin != null
          ? Math.max(
              1,
              Math.round(
                snapshot.etaToPatientMin -
                  (job?.acceptedAt ? Math.max(0, now - Date.parse(job.acceptedAt)) / 60000 : 0)
              )
            )
          : null,
      distanceM: assigned?.distanceM ?? (km != null ? Math.round(km * 1000) : null),
            travelMode: snapshot.travelMode,
      // real values made by the backend when the booking is created (e.g. LABLY001NG and 202601)
      sampleId: job?.sampleId ?? null,
      regNo: job?.regNo ?? null,
    };
    }, [phase, snapshot, job?.scientistId, job?.acceptedAt, job?.sampleId, job?.regNo, assigned?.distanceM, liveEta, now]);

  const scientistPosition = useMemo(() => {
    if (phase !== "found") return null;
    if (assigned) return assigned;
    if (snapshot?.latitude != null && snapshot?.longitude != null && job?.scientistId) {
      return {
        id: String(job.scientistId),
        lat: snapshot.latitude,
        lng: snapshot.longitude,
        distanceM:
          snapshot.distanceToPatientKm != null
            ? Math.round(snapshot.distanceToPatientKm * 1000)
            : null,
      };
    }
    return null;
  }, [phase, assigned, snapshot, job?.scientistId]);

  return {
    phase,
        jobStatus,
    // why there is no coverage: { reason, missing: ["scientist"|"hub"], message } or null
    noCoverage: phase === "not-found" ? job?.noCoverage ?? null : null,
    notifiedCount: job ? notifiedCount : 0,
    secondsLeft: job ? secondsLeft : 0,
        riders,
    radiusM,
    scientist,
    scientistPosition,
    // Booking Timeline from the server: { done, sampleCode, paymentRequired } (see backend services/bookingProgressCore.js)
    progress: job?.progressView ?? null,
    paymentPending,
    // every test on this booking (the number on the test-tube button)
    tests: job?.resolvedTests ?? [],
  };
}
