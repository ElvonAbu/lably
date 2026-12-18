import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { createClient } from "@supabase/supabase-js";
import { getTestRequest } from "../api/testRequestApi";

/**
 * hooks/useJobRealtime.js  (PHASE 1: sends the Supabase token)
 * Live view of one TestRequest for the patient UI.
 *
 *   const { job, notifiedCount, status, secondsLeft } = useJobRealtime(jobId);
 *
 * - Socket.IO "job_update" gives instant updates.
 * - A 3s poll of GET /testrequest/:id is the safety net if the socket drops.
 * - secondsLeft counts down to matchingState.expiresAt (the server's 48s
 *   deadline), so the UI timer and the backend can never disagree.
 * - The socket now authenticates with the user's Supabase access token.
 *
 * Needs:  npm i socket.io-client
 */
const API_URL =
  import.meta.env.VITE_API_URL ||
  `${window.location.protocol}//${window.location.hostname}:3000`;
// "/api" (proxied by Vite) is not a socket address: the socket connects to this page's own origin
const SOCKET_URL = API_URL.startsWith("/") ? window.location.origin : API_URL;

// Same pattern as apiClient.js / ProtectedRoute.jsx: same project, same stored session.
const supabase = createClient(
  import.meta.env.VITE_supabaseurl,
  import.meta.env.VITE_supabasekey
);

export function useJobRealtime(jobId) {
  const [job, setJob] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const jobRef = useRef(null);

  useEffect(() => {
    if (!jobId) return undefined;
    let stopped = false;
    // A new request must never inherit fields from the previous one.
    jobRef.current = null;

    const apply = (next) => {
      if (stopped || !next) return;
      jobRef.current = next;
      setJob(next);
    };

    // 1) first load + 3s polling fallback
    const poll = () =>
      getTestRequest(jobId)
        .then((r) => apply(r?.data))
        .catch(() => {});
    poll();
    const pollTimer = setInterval(poll, 3000);

    // 2) realtime (authenticated). `auth` is a function so every (re)connect
    // attempt sends the freshest token.
    const socket = io(SOCKET_URL, {
      transports: ["polling", "websocket"],
      auth: (cb) => {
        supabase.auth
          .getSession()
          .then(({ data }) => cb({ token: data?.session?.access_token || "" }))
          .catch(() => cb({ token: "" }));
      },
    });

    let refreshedOnce = false;
    socket.on("connect", () => {
      refreshedOnce = false;
      socket.emit("join", { jobId }, (res) => {
        if (res && res.ok === false) {
          console.warn("socket join refused:", res.error);
        }
      });
    });

    // Token expired/invalid: refresh the session once and try again.
    // (If it still fails, the 3s poll keeps the screen correct.)
    socket.on("connect_error", async (err) => {
      if (stopped || err?.message !== "unauthorized" || refreshedOnce) return;
      refreshedOnce = true;
      try {
        await supabase.auth.refreshSession();
      } catch {
        /* poll fallback covers us */
      }
      if (!stopped) socket.connect();
    });

    socket.on("job_update", (payload) => {
      if (String(payload?.job?._id) === String(jobId)) {
        // socket copy has no scientist id list; merge over what we have
        apply({ ...(jobRef.current || {}), ...payload.job });
      }
    });

    return () => {
      stopped = true;
      clearInterval(pollTimer);
      socket.disconnect();
    };
  }, [jobId]);

  // countdown to the server's expiresAt
  const expiresAt = job?.matchingState?.expiresAt;
  const status = job?.Status;
  useEffect(() => {
    if (!expiresAt || status !== "Searching") {
      setSecondsLeft(0);
      return undefined;
    }
    const tick = () =>
      setSecondsLeft(
        Math.max(0, Math.ceil((new Date(expiresAt).getTime() - Date.now()) / 1000))
      );
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [expiresAt, status]);

  return {
    job,
    status,
    notifiedCount: job?.matchingState?.notifiedCount ?? 0,
    secondsLeft,
  };
}
