import { io } from "socket.io-client";
import { createClient } from "@supabase/supabase-js";

/**
 * comms/socket.js: ONE shared, authenticated socket for chat + call events.
 * (useJobRealtime keeps its own per-job socket for matching updates.)
 */
const API_URL =
  import.meta.env.VITE_API_URL ||
  `${window.location.protocol}//${window.location.hostname}:3000`;
// "/api" (proxied by Vite) is not a socket address: the socket connects to this page's own origin
const SOCKET_URL = API_URL.startsWith("/") ? window.location.origin : API_URL;

const supabase = createClient(import.meta.env.VITE_supabaseurl, import.meta.env.VITE_supabasekey);

let socket = null;
let refreshedOnce = false;

export function getSocket() {
  if (socket) return socket;
  socket = io(SOCKET_URL, {
    transports: ["websocket", "polling"], // websocket straight away; long-polling only if it cannot connect
    auth: (cb) => {
      const actor = window.location.pathname.startsWith("/scientist-job") ? sessionStorage.getItem("lably_actor_token") : null; // scientist email-link session (that page only)
      if (actor) return cb({ token: actor });
      supabase.auth
        .getSession()
        .then(({ data }) => cb({ token: data?.session?.access_token || "" }))
        .catch(() => cb({ token: "" }));
    },
  });
  socket.on("connect", () => {
    refreshedOnce = false;
  });
  socket.on("connect_error", async (err) => {
    if (err?.message !== "unauthorized" || refreshedOnce) return;
    refreshedOnce = true;
    try {
      await supabase.auth.refreshSession();
    } catch {
      /* ignore */
    }
    socket.connect();
  });
  return socket;
}

export function closeSocket() {
  socket?.disconnect();
  socket = null;
}

export async function myUserId() {
  const { data } = await supabase.auth.getSession();
  return data?.session?.user?.id || null;
}
