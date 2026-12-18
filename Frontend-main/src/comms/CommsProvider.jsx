import { useEffect, useRef, useState } from "react";
import { getSocket, myUserId } from "./socket";
import { CommsContext } from "./commsContext";
import { micConstraints, getAudioMode } from "../utils/audioMode";
import { createRecorder, resetSampler, sampleStats, diagnose } from "./pcTap";
import * as api from "../api/commsApi";
import CallOverlay from "./CallOverlay";
import EnableAlerts from "./EnableAlerts";
import { DEV_TOOLS } from "../devTools";
import { initNative, isNative, nativeEndCall, nativeEndAll } from "./native";

/**
 * comms/CommsProvider.jsx
 * Runs calls for the whole app (mount once, inside the logged-in layout).
 *  - The SERVER owns call state and picks nothing: the CALLER chooses the provider
 *    (livekit | daily | agora) and the other side follows it.
 *  - Each provider has an adapter in ./providers with the same small interface:
 *      connect(join, micTrack), setMuted(bool), setMic(track), hasMic(), remoteCount(), startAudio(), leave()
 *  - Realtime events are the fast path; polling is the safety net (dead sockets on phones).
 *  - The microphone is opened on the tap (Call / Answer / Rejoin) and handed to whichever provider.
 *  - Audio quality is measured the same way for every provider (see pcTap.js) and saved per call.
 */

const LOADERS = {
  livekit: () => import("./providers/livekit.js"),
  daily: () => import("./providers/daily.js"),
  agora: () => import("./providers/agora.js"),
};

/**
 * The in-app ringtone. ONE instance for the whole app (it used to be rebuilt on every render, which stacked several rings on top of each other).
 * - Plays only while LABLY is on screen. If a call arrives while the app is hidden, the phone's alert sound is the only sound;
 *   the ring starts when the person opens the app (the alerts on screen are closed first).
 * - Browsers allow sound only after one tap on the page: the first tap anywhere unlocks it (Web Audio, nothing audible).
 * - Put your own ring at Frontend-main/public/ringtone.mp3 to replace the built-in one. iPhone web apps cannot vibrate; Android can.
 */
let ringerSingleton = null;
const getRinger = () => ringerSingleton || (ringerSingleton = makeRinger());

function makeRinger() {
  let ctx = null;
  let src = null;
  let vibTimer = null;
  let want = false; // a call is ringing right now
  let built = null;
  let custom = null;
  let probed = false;

  const getCtx = () => {
    if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { ctx = null; } }
    return ctx;
  };
  // soft marimba-style ring, generated in memory
  const ringBuffer = (c) => {
    if (built) return built;
    const rate = 16000;
    const total = Math.floor(rate * 3.2);
    const buf = c.createBuffer(1, total, rate);
    const d = buf.getChannelData(0);
    const note = (start, f, len = 0.5) => {
      const n = Math.floor(rate * len);
      for (let i = 0; i < n && start + i < total; i += 1) {
        const t = i / rate;
        d[start + i] += Math.exp(-t * 7) * Math.min(1, i / 60) * 0.45 * (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 3.9 * t) * Math.exp(-t * 20));
      }
    };
    const melody = [659, 784, 988, 784, 659, 784, 1319, 988];
    [0, 1.6].forEach((base) => melody.forEach((f, i) => note(Math.floor(rate * (base + i * 0.16)), f)));
    built = buf;
    return buf;
  };
  const stopSound = () => { try { src?.stop(); } catch { /* already stopped */ } src = null; };
  const stopVibe = () => { clearInterval(vibTimer); vibTimer = null; try { navigator.vibrate?.(0); } catch { /* not supported */ } };
  const visible = () => document.visibilityState === "visible";

  const playSound = () => {
    const c = ctx;
    if (!want || !visible() || src || !c || c.state !== "running") return;
    const s = c.createBufferSource();
    s.buffer = custom || ringBuffer(c);
    s.loop = true;
    s.connect(c.destination);
    s.start();
    src = s;
  };
  const buzz = () => { try { navigator.vibrate?.([500, 250, 500, 250, 500]); } catch { /* not supported */ } };
  const begin = () => {
    playSound();
    if (!vibTimer && want && visible()) { buzz(); vibTimer = setInterval(buzz, 2500); }
  };

  const unlock = () => {
    const c = getCtx();
    if (!c) return;
    c.resume?.().then(() => { if (want) begin(); }).catch(() => {});
    try { const s = c.createBufferSource(); s.buffer = c.createBuffer(1, 1, 22050); s.connect(c.destination); s.start(0); } catch { /* ignore */ }
    try { navigator.vibrate?.(1); } catch { /* not supported */ }
    if (!probed) {
      probed = true;
      fetch("/ringtone.mp3").then((r) => ((r.headers.get("content-type") || "").startsWith("audio") ? r.arrayBuffer() : null))
        .then((ab) => (ab ? c.decodeAudioData(ab) : null)).then((b) => { if (b) custom = b; }).catch(() => {});
    }
  };
  ["pointerdown", "touchend", "click", "keydown"].forEach((ev) => window.addEventListener(ev, unlock, { passive: true }));
  document.addEventListener("visibilitychange", () => {
    if (!visible()) { stopSound(); stopVibe(); } else if (want) begin();
  });

  return {
    start() {
      if (isNative()) return; // inside the native app the phone's own call screen rings
      want = true;
      getCtx()?.resume?.().then(() => begin()).catch(() => {});
      begin();
    },
    stop() {
      want = false;
      stopSound();
      stopVibe();
    },
  };
}

// Some SDKs (Daily) throw plain objects, not Errors: make every kind readable in the log.
const errStr = (e) => {
  if (!e) return "unknown error";
  if (typeof e === "string") return e;
  const base = e.errorMsg || e.error?.msg || e.message;
  if (base) return `${e.name ? `${e.name}: ` : ""}${base}`;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
};

function friendly(e) {
  const m = e?.message;
  if (m === "busy") return "Someone is already on a call";
  if (m === "other_party_not_reachable") return "This person can't receive calls yet";
  if (m === "calls_closed") return "Calls are only available during an active request";
  if (m === "provider_not_configured") return "That provider has no keys on the server yet";
  if (m === "provider_error") return "The call provider refused the setup (see the server log)";
  return "Couldn't start the call";
}

export default function CommsProvider({ children }) {
  const [call, setCall] = useState(null); // { callId, jobId, provider, status, otherName, iAmCaller }
  const [muted, setMuted] = useState(false);
  const [notice, setNotice] = useState("");
  const [needsAudioTap, setNeedsAudioTap] = useState(false);
  const [connectedAt, setConnectedAt] = useState(null);

  // download the call engine in the background so the first call does not wait for it
  useEffect(() => {
    const t = setTimeout(() => LOADERS.livekit?.().catch(() => {}), 2500);
    return () => clearTimeout(t);
  }, []);
  const [socketState, setSocketState] = useState({ connected: false, transport: "-" });
  // true while the patient's Found screen draws the outgoing / in-progress call itself (ScientistCallPage)
  const [leadCallUi, setLeadCallUi] = useState(false);
  const [debugLog, setDebugLog] = useState([]);
  const [liveStats, setLiveStats] = useState(null);
  const [lastCall, setLastCall] = useState(null); // the call that just ended (for rating it)

  const callRef = useRef(null);
  callRef.current = call;
  const engineRef = useRef(null);
  const micRef = useRef(null); // MediaStreamTrack opened on the tap
  const recorderRef = useRef(null);
  const playoutRef = useRef(0.15); // current jitter buffer for incoming call audio (seconds)
  // e.g. "iPhone installed app", "iPhone Safari", "Mac Chrome": so every row of the call table says what it was
  const deviceLabel = () => {
    const ua = navigator.userAgent || "";
    const standalone = window.matchMedia?.("(display-mode: standalone)")?.matches === true || navigator.standalone === true;
    const os = /iPhone|iPad|iPod/i.test(ua) ? "iPhone" : /Android/i.test(ua) ? "Android" : /Mac/i.test(ua) ? "Mac" : /Windows/i.test(ua) ? "Windows" : "Other";
    const browser = /Edg\//.test(ua) ? "Edge" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Safari/.test(ua) ? "Safari" : "browser";
    return standalone ? `${os} installed app` : `${os} ${browser}`;
  };
  const reconnectsRef = useRef(0); // times the call lost and restored its connection
  const worstQualityRef = useRef(null); // worst rating LiveKit gave this device
  const regionRef = useRef(null);
  const firstAudibleRef = useRef(null); // ms after connecting until the other person was first heard
  const connectStartRef = useRef(0); // when the person tapped call / answer (to measure how long connecting takes)
  const connectMsRef = useRef(null);
  const joinStartRef = useRef(0);
  const joinMsRef = useRef(null);
  const micMuteCountRef = useRef(0); // times the PHONE muted the microphone track during a call
  const micInfoRef = useRef(null); // what the phone actually gave the microphone (sample rate, processing)
  const leavingRef = useRef(false);
  const joiningRef = useRef(false);
  const wakeRef = useRef(null);
  const ringer = getRinger();
  const meRef = useRef(null);
  const chatJobRef = useRef(null);
  const logRef = useRef([]);
  const recoverRef = useRef(() => {});
  const syncRef = useRef(() => {});
  const updateRef = useRef(() => {});
  const aloneRef = useRef(null); // timer: the other side left the audio
  const hangupRef = useRef(() => {});

  const log = (msg) => {
    console.log("[LABLY]", msg);
    logRef.current = [...logRef.current.slice(-99), `${new Date().toLocaleTimeString()}  ${msg}`];
    setDebugLog(logRef.current);
  };

  // ---------- microphone (opened on a tap, then handed to the provider) ----------
  const prepareMic = async () => {
    if (micRef.current?.readyState === "live") return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: micConstraints(), // mode: see utils/audioMode.js (?audio=raw|echo|processed)
      });
      micRef.current = stream.getAudioTracks()[0];
      micInfoRef.current = micRef.current.getSettings?.() || null;
      micMuteCountRef.current = 0;
      micRef.current.addEventListener?.("mute", () => {
        micMuteCountRef.current += 1;
        log("the phone muted the microphone");
      });
      const m = micInfoRef.current;
      log(`microphone ready${m ? `: ${m.sampleRate || "?"} Hz, echo ${m.echoCancellation}, noise ${m.noiseSuppression}, auto-gain ${m.autoGainControl} (mode ${getAudioMode()})` : ""}`);
      return true;
    } catch (e) {
      log(`microphone failed: ${errStr(e)}`);
      return false;
    }
  };
  const releaseMic = () => {
    try {
      micRef.current?.stop();
    } catch {
      /* already stopped */
    }
    micRef.current = null;
  };

  const dropEngine = () => {
    const e = engineRef.current;
    engineRef.current = null;
    if (e) e.leave().catch(() => {});
  };

  const endedTimer = useRef(null);
  const acceptRef = useRef(null);
  // Accept pressed on the notification: answer as soon as the ringing call has loaded
  const autoAcceptRef = useRef(typeof window !== "undefined" && window.location.hash === "#lably-accept");
  const declineRef = useRef(null);
  // keepScreen: the call screen stays for 3 s showing the outcome (Declined / No answer / Missed call), then closes
  const cleanup = (text, keepScreen = false) => {
    const c = callRef.current;
    leavingRef.current = true;
    joiningRef.current = false;
    clearTimeout(aloneRef.current);
    ringer.stop();
    nativeEndCall(c?.callId); // closes the phone's own call screen too (no-op in a browser)

    // save what we measured on this device for this call (used to compare providers)
    const rec = recorderRef.current;
    recorderRef.current = null;
    if (c && rec && rec.count() >= 5) {
      const summary = rec.summary();
      const mic = micInfoRef.current;
      const { verdict, reasons } = diagnose(summary, mic, { micMuteEvents: micMuteCountRef.current, joinMs: joinMsRef.current });
      const full = {
        ...summary,
        mic: mic && { sampleRate: mic.sampleRate, channelCount: mic.channelCount, echoCancellation: mic.echoCancellation, noiseSuppression: mic.noiseSuppression, autoGainControl: mic.autoGainControl },
        micMuteEvents: micMuteCountRef.current,
        device: deviceLabel(),
        region: regionRef.current,
        reconnects: reconnectsRef.current,
        lkWorst: worstQualityRef.current,
        firstAudibleMs: firstAudibleRef.current,
        connectMs: connectMsRef.current,
        joinMs: joinMsRef.current,
        audioMode: getAudioMode(),
        standalone: window.matchMedia?.("(display-mode: standalone)")?.matches === true || navigator.standalone === true,
        verdict,
        reasons,
      };
      log(`call quality: ${verdict}`);
      api.postQuality(c.callId, { summary: full }).catch(() => {});
      setLastCall({ callId: c.callId, provider: c.provider });
    }
    setLiveStats(null);

    dropEngine();
    releaseMic();
    document.querySelectorAll("[data-lably-call]").forEach((e) => e.remove());
    wakeRef.current?.release?.().catch(() => {});
    wakeRef.current = null;
    clearTimeout(endedTimer.current);
    if (keepScreen && c && text) {
      setCall({ ...c, status: "ended", endText: text, endTone: keepScreen });
      endedTimer.current = setTimeout(() => setCall((x) => (x && x.status === "ended" ? null : x)), 3500);
    } else {
      setCall(null);
      if (text) setNotice(text);
    }
    setMuted(false);
    setConnectedAt(null);
    connectMsRef.current = null;
    setNeedsAudioTap(false);
    log(`call closed${text ? `: ${text}` : ""}`);
  };

  const markConnected = () => {
    setCall((c) => (c ? { ...c, status: "connected" } : c));
    setConnectedAt((t) => t || Date.now());
    if (joinStartRef.current && joinMsRef.current == null) joinMsRef.current = Date.now() - joinStartRef.current;
    if (connectStartRef.current && connectMsRef.current == null) {
      connectMsRef.current = Date.now() - connectStartRef.current;
      log(`connected: ${(connectMsRef.current / 1000).toFixed(1)} s after the tap, ${((joinMsRef.current || 0) / 1000).toFixed(1)} s of that joining`);
    }
  };

  /** Join the call with whichever provider the caller chose. */
  const connectEngine = async (providerId, join) => {
    leavingRef.current = false;
    reconnectsRef.current = 0;
    worstQualityRef.current = null;
    regionRef.current = null;
    firstAudibleRef.current = null;
    joinStartRef.current = Date.now(); // from here to "connected" = the technical join time (without ringing)
    joinMsRef.current = null;
    const load = LOADERS[providerId];
    if (!load) throw new Error(`unknown provider ${providerId}`);
    const make = (await load()).default;
    let engine = null;
    const mine = () => engineRef.current === engine;
    engine = await make({
      log: (m) => log(`${providerId}: ${m}`),
      onRemoteJoined: () => {
        if (!mine()) return;
        clearTimeout(aloneRef.current);
        log("other side joined the audio");
        markConnected();
      },
      // Saves free minutes: if the other side leaves and does not come back, end the call instead of idling in the room.
      onRemoteLeft: () => {
        if (!mine()) return;
        log("other side left the audio");
        clearTimeout(aloneRef.current);
        aloneRef.current = setTimeout(() => {
          if (mine() && engineRef.current?.remoteCount() === 0) {
            log("other side did not come back: ending the call");
            hangupRef.current("The other person disconnected");
          }
        }, 45000);
      },
      onReconnecting: () => {
        if (!mine()) return;
        reconnectsRef.current += 1;
        log(`connection lost: reconnecting (${reconnectsRef.current})`);
        setCall((c) => (c ? { ...c, status: "reconnecting" } : c));
      },
      // LiveKit's own rating of this device's connection; the worst one seen during the call is reported
      onQuality: (q) => {
        const order = ["excellent", "good", "poor", "lost"];
        const cur = order.indexOf(String(q));
        if (cur > order.indexOf(worstQualityRef.current || "excellent")) worstQualityRef.current = String(q);
        else if (!worstQualityRef.current && cur >= 0) worstQualityRef.current = String(q);
      },
      onReconnected: () => mine() && markConnected(),
      onDisconnected: (why) => {
        log(`${providerId}: disconnected (${why})`);
        if (!leavingRef.current && mine()) recoverRef.current();
      },
      onNeedsAudioTap: (v) => setNeedsAudioTap(!!v),
    });
    engineRef.current = engine;
    log(`connecting (${providerId})`);
    await Promise.race([
      engine.connect(join, micRef.current || null),
      new Promise((_, rej) => setTimeout(() => rej(new Error(`timed out connecting to ${providerId}`)), 25000)),
    ]);
    regionRef.current = engine.info?.().region || null;
    log(`${providerId}: connected${regionRef.current ? ` (edge region ${regionRef.current})` : ""}`);
    if (!engine.hasMic()) setNotice("Mic unavailable: you can hear them but they can't hear you. Tap the mic button to retry.");
    if (engine.remoteCount() > 0) markConnected();
    else setCall((c) => (c ? { ...c, status: "connecting" } : c));
    joiningRef.current = false;
    try {
      wakeRef.current = await navigator.wakeLock?.request("screen");
    } catch {
      /* not supported */
    }
  };

  // Dropped connection (not a hang-up): the call stays alive on the server, so rejoin it.
  recoverRef.current = async () => {
    const c = callRef.current;
    if (!c) return;
    setCall((x) => (x ? { ...x, status: "reconnecting" } : x));
    for (let i = 0; i < 6; i += 1) {
      if (leavingRef.current) return;
      dropEngine();
      await new Promise((r) => setTimeout(r, Math.min(1000 * (i + 1), 5000)));
      try {
        log(`rejoin attempt ${i + 1}`);
        if (micRef.current?.readyState !== "live") await prepareMic();
        const t = await api.getCallToken(c.callId);
        await connectEngine(t.call.provider, t.join);
        return;
      } catch (e) {
        log(`rejoin failed: ${errStr(e)} status=${e?.status}`);
        if ([403, 404, 409].includes(e?.status)) return cleanup("Call ended");
      }
    }
    cleanup("Connection lost");
  };

  // One place that applies a server call state to the screen.
  updateRef.current = (p) => {
    const c = callRef.current;
    if (!c || p.callId !== c.callId || p.status === "RINGING" || c.status === "ended") return;
    log(`server says call is ${p.status} (I am ${c.status})`);
    if (p.status === "ACCEPTED") {
      if (c.status === "ringing-out") {
        if (joiningRef.current) return; // socket + poll can both report this: join only once
        joiningRef.current = true;
        setCall((x) => ({ ...x, status: "connecting" }));
        api
          .getCallToken(c.callId)
          .then((t) => connectEngine(t.call.provider, t.join))
          .catch((e) => {
            log(`caller connect failed: ${errStr(e)} status=${e?.status}`);
            api.endCall(c.callId).catch(() => {});
            cleanup("Couldn't connect the call");
          });
      } else if (c.status === "ringing-in") {
        cleanup(); // answered on another device
      }
      return;
    }
    const text = {
      DECLINED: c.iAmCaller ? "Call declined" : "",
      CANCELLED: c.iAmCaller ? "" : "Missed call",
      MISSED: c.iAmCaller ? "No answer" : "Missed call",
      ENDED: "Call ended",
      FAILED: "Call failed",
    }[p.status];
    cleanup(text || "", ["DECLINED", "MISSED", "CANCELLED"].includes(p.status) && text ? "bad" : false);
  };

  // Resync with the server (reload, reconnect, tab focus, polling).
  syncRef.current = async () => {
    try {
      const c = callRef.current;
      if (c?.status === "ended") return;
      if (c) {
        const r = await api.getCallState(c.callId);
        updateRef.current(r.call);
        return;
      }
      const r = await api.getActiveCall();
      if (!r.call) { nativeEndAll(); return; } // caller gave up: take the call screen down
      const base = { callId: r.call.callId, jobId: r.call.jobId, provider: r.call.provider, otherName: r.otherName, iAmCaller: r.iAmCaller };
      if (r.call.status === "RINGING" && r.call.ringExpiresAt && Date.parse(r.call.ringExpiresAt) <= Date.now()) { nativeEndAll(); return; } // already over
      if (r.call.status === "RINGING") {
        log("found an incoming call by polling");
        setCall({ ...base, status: "ringing-in", iAmCaller: false });
        if (autoAcceptRef.current) {
          autoAcceptRef.current = false;
          log("Accept was pressed on the notification: answering");
          setTimeout(() => acceptRef.current?.(), 400);
        } else ringer.start();
      } else if (r.call.status === "ACCEPTED") {
        setCall({ ...base, status: "rejoin" });
      }
    } catch {
      /* offline: next sync will fix it */
    }
  };

  // Accept pressed on the notification while the call arrives by socket: answer once it shows as ringing
  useEffect(() => {
    if (call?.status === "ringing-in" && autoAcceptRef.current) {
      autoAcceptRef.current = false;
      setTimeout(() => acceptRef.current?.(), 300);
    }
  }, [call?.status]);

  // Native app only: the phone's own call screen (CallKit / Android) answers or declines through these.
  useEffect(() => {
    if (!isNative()) return undefined;
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    let stop = () => {};
    let alive = true;
    initNative({
      log,
      onAnswered: async (callId) => {
        await syncRef.current(); // the app may have just been woken: load the ringing call first
        for (let i = 0; i < 40; i += 1) {
          const c = callRef.current;
          if (c && c.callId === callId && c.status === "ringing-in") return acceptRef.current();
          if (c && c.callId === callId) return undefined; // already past ringing
          await sleep(250);
        }
        return nativeEndCall(callId); // call no longer exists
      },
      onRejected: async (callId) => {
        await syncRef.current();
        const c = callRef.current;
        if (c && c.callId === callId && c.status === "ringing-in") declineRef.current();
        else api.declineCall(callId).catch(() => {});
      },
    }).then((s2) => { if (alive) stop = s2; else s2(); });
    return () => { alive = false; stop(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    myUserId().then((id) => (meRef.current = id));
    const s = getSocket();
    const snap = () => setSocketState({ connected: s.connected, transport: s.io?.engine?.transport?.name || "-" });
    const onIncoming = (p) => {
      log(`incoming call (socket, ${p.provider})`);
      if (callRef.current && callRef.current.status !== "ended") return;
      clearTimeout(endedTimer.current);
      setCall({ callId: p.callId, jobId: p.jobId, provider: p.provider, status: "ringing-in", otherName: p.fromName, iAmCaller: false });
      ringer.start();
    };
    const onUpdate = (p) => updateRef.current(p);
    const onConnect = () => {
      log(`socket connected (${s.io?.engine?.transport?.name})`);
      snap();
      s.io?.engine?.on("upgrade", (t) => {
        log(`socket upgraded to ${t?.name}`);
        snap();
      });
      syncRef.current();
    };
    const onDisconnect = (reason) => {
      log(`socket disconnected: ${reason}`);
      snap();
    };
    const onError = (err) => {
      log(`socket error: ${err?.message}`);
      snap();
    };
    const onMessage = (m) => {
      if (m.senderId !== meRef.current && chatJobRef.current !== m.jobId) setNotice("New message");
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      syncRef.current();
      // the person is in the app: the alerts on screen and the icon badge have done their job
      navigator.clearAppBadge?.().catch?.(() => {});
      navigator.serviceWorker?.getRegistration().then((r) => r?.getNotifications().then((l) => l.forEach((n) => n.close()))).catch(() => {});
    };
    onVisible(); // also on open
    s.on("call:incoming", onIncoming);
    s.on("call:update", onUpdate);
    s.on("connect", onConnect);
    s.on("disconnect", onDisconnect);
    s.on("connect_error", onError);
    s.on("message:new", onMessage);
    document.addEventListener("visibilitychange", onVisible);
    let lastWake = 0;
    const onWake = () => {
      if (Date.now() - lastWake < 1500) return; // visibility + focus + pageshow all fire together: once is enough
      lastWake = Date.now();
      syncRef.current();
    };
    window.addEventListener("focus", onWake);
    window.addEventListener("pageshow", onWake);
    const onSw = (e) => {
      // an alert that arrived while the app is on screen: show it as a banner (App.jsx)
      if (e?.data?.type === "alert") {
        window.dispatchEvent(new CustomEvent("lably:alert", { detail: e.data }));
        return;
      }
      if (e?.data?.type !== "sync") return;
      // a tapped notification (message, payment, timeline) says where it should open: App.jsx moves there
      if (e.data.url && e.data.url !== "/") window.dispatchEvent(new CustomEvent("lably:open", { detail: e.data.url }));
      if (e.data.accept) {
        autoAcceptRef.current = true;
        if (callRef.current?.status === "ringing-in") { autoAcceptRef.current = false; acceptRef.current?.(); return; }
      }
      syncRef.current();
    };
    if (autoAcceptRef.current) window.history.replaceState(null, "", window.location.pathname + window.location.search);
    navigator.serviceWorker?.addEventListener("message", onSw);
    // opened from a notification: the login/session may not be ready yet, so look a few times in the first seconds
    const launchTimers = [800, 2000, 4000, 7000, 11000].map((ms) => setTimeout(() => syncRef.current(), ms));
    snap();
    if (s.connected) log(`socket already connected (${s.io?.engine?.transport?.name})`);
    syncRef.current();
    return () => {
      s.off("call:incoming", onIncoming);
      s.off("call:update", onUpdate);
      s.off("connect", onConnect);
      s.off("disconnect", onDisconnect);
      s.off("connect_error", onError);
      s.off("message:new", onMessage);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onWake);
      window.removeEventListener("pageshow", onWake);
      navigator.serviceWorker?.removeEventListener("message", onSw);
      launchTimers.forEach(clearTimeout);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // While ringing, poll the server every 4 s as a safety net for missed socket events.
  const ringingStatus = call?.status === "ringing-in" || call?.status === "ringing-out";
  useEffect(() => {
    if (!ringingStatus) return undefined;
    const t = setInterval(() => syncRef.current(), 4000);
    return () => clearInterval(t);
  }, [ringingStatus, call?.callId]);

  // While idle, look for incoming calls: every 3 s if the socket is down, every 20 s otherwise.
  const hasCall = !!call;
  useEffect(() => {
    if (hasCall) return undefined;
    const ms = socketState.connected ? 20000 : 3000;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") syncRef.current();
    }, ms);
    return () => clearInterval(t);
  }, [hasCall, socketState.connected]);

  // Measure audio quality once a second while connected (same method for every provider).
  const isConnected = call?.status === "connected";
  useEffect(() => {
    if (!isConnected) return undefined;
    if (!recorderRef.current) recorderRef.current = createRecorder();
    resetSampler();
    playoutRef.current = 0.15;
    let stop = false;
    const id = setInterval(async () => {
      const s = await sampleStats();
      if (stop || !s) return;
      setLiveStats(s);
      recorderRef.current?.add(s);
      if (firstAudibleRef.current == null && s.inLevel > 0.01 && joinStartRef.current) {
        firstAudibleRef.current = Math.max(0, Date.now() - (joinStartRef.current + (joinMsRef.current || 0)));
      }

      // This side is hearing broken-up audio even though the network looks fine: hold back a little more audio.
      // (it only ever goes up during a call; trades a bit more delay for smooth sound)
      const patched = s.concealPct;
      const want = patched > 20 ? 0.5 : patched > 8 ? 0.3 : 0.15;
      if (want > playoutRef.current) {
        playoutRef.current = want;
        engineRef.current?.setPlayoutDelay?.(want);
        log(`incoming audio was ${Math.round(patched)}% patched: jitter buffer raised to ${Math.round(want * 1000)} ms`);
      }
    }, 1000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [isConnected]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  // ---------------- actions ----------------
  const startCall = async (jobId, provider) => {
    if (callRef.current && callRef.current.status !== "ended") return;
    clearTimeout(endedTimer.current);
    connectStartRef.current = Date.now();
    const micP = prepareMic(); // while the server sets the call up
    try {
      const startP = api.startCall(jobId, provider);
      startP.catch(() => {});
      if (!(await micP)) {
        startP.then((x) => api.endCall(x.call.callId)).catch(() => {});
        return setNotice("Allow microphone access to make calls");
      }
      const r = await startP;
      log(`calling via ${r.call.provider} (call ${r.call.callId})`);
      if (r.push) log(`alert to the other phone: ${r.push.devices} device(s), ${r.push.accepted} accepted${r.push.detail?.length ? ` (${r.push.detail.join(" | ")})` : ""}`);
      setLastCall(null);
      setCall({ callId: r.call.callId, jobId, provider: r.call.provider, status: "ringing-out", otherName: r.otherName, iAmCaller: true });
    } catch (e) {
      log(`start failed: ${errStr(e)} status=${e?.status}`);
      releaseMic();
      setNotice(friendly(e));
    }
  };

  const accept = async () => {
    const c = callRef.current;
    if (!c || c.status !== "ringing-in" || joiningRef.current) return;
    joiningRef.current = true;
    connectStartRef.current = Date.now();
    ringer.stop();
    setLastCall(null);
    setCall((x) => (x ? { ...x, status: "connecting" } : x));
    log("answering");
    // the microphone and the server request run at the same time (they used to wait for each other)
    const micP = prepareMic();
    const acceptP = api.acceptCall(c.callId); // fails if the call is no longer ringing
    acceptP.catch(() => {});
    if (!(await micP)) {
      joiningRef.current = false;
      api.endCall(c.callId).catch(() => {});
      cleanup("Allow microphone access to answer");
      return;
    }
    try {
      const r = await acceptP;
      await connectEngine(r.call.provider, r.join);
    } catch (e) {
      log(`answer failed: ${errStr(e)} status=${e?.status}`);
      if (e?.status !== 409) api.endCall(c.callId).catch(() => {});
      cleanup(e?.status === 409 ? "This call is no longer available" : "Couldn't connect the call");
    }
  };

  const rejoin = async () => {
    const c = callRef.current;
    if (!c || joiningRef.current) return;
    joiningRef.current = true;
    if (!(await prepareMic())) {
      joiningRef.current = false;
      return setNotice("Allow microphone access to rejoin");
    }
    setCall((x) => (x ? { ...x, status: "connecting" } : x));
    try {
      const t = await api.getCallToken(c.callId);
      await connectEngine(t.call.provider, t.join);
    } catch (e) {
      log(`rejoin failed: ${errStr(e)} status=${e?.status}`);
      cleanup(e?.status === 409 ? "Call ended" : "Couldn't reconnect");
    }
  };

  const decline = async () => {
    const c = callRef.current;
    if (!c) return;
    cleanup();
    api.declineCall(c.callId).catch(() => {});
  };
  acceptRef.current = accept;
  declineRef.current = decline;
  const cancel = async () => {
    const c = callRef.current;
    if (!c) return;
    cleanup();
    api.cancelCall(c.callId).catch(() => {});
  };
  const hangup = async (text) => {
    const c = callRef.current;
    if (!c) return;
    cleanup(typeof text === "string" ? text : ""); // your own hang-up needs no message
    api.endCall(c.callId).catch(() => {});
  };

  hangupRef.current = hangup;

  const toggleMute = async () => {
    const e = engineRef.current;
    if (!e) return;
    try {
      if (!e.hasMic()) {
        // the mic was unavailable: this tap retries it
        if (!(await prepareMic())) return setNotice("Allow microphone access");
        await e.setMic(micRef.current);
        setMuted(false);
        log("microphone published later");
        return;
      }
      const next = !muted;
      await e.setMuted(next);
      setMuted(next);
    } catch (err) {
      log(`mic action failed: ${errStr(err)}`);
      setNotice("Couldn't change the mic");
    }
  };
  const enableAudio = () => engineRef.current?.startAudio?.().then(() => setNeedsAudioTap(false)).catch(() => {});

  const value = {
    call, muted, notice, needsAudioTap, connectedAt, socketState, debugLog, liveStats, lastCall,
    startCall, accept, decline, cancel, hangup, toggleMute, enableAudio, rejoin,
    clearNotice: () => setNotice(""),
    showNotice: (text) => setNotice(text),
    leadCallUi,
    setLeadCallUi,
    dismissEnded: () => { clearTimeout(endedTimer.current); setCall((x) => (x && x.status === "ended" ? null : x)); },
    setChatOpen: (jobId) => {
      chatJobRef.current = jobId;
    },
  };

  return (
    <CommsContext.Provider value={value}>
      {children}
      <CallOverlay />
      <EnableAlerts />
      {DEV_TOOLS && !call && window.location.pathname !== "/call-test" && (
        <a className="lc-devlink" href="/call-test">
          Dev tools
        </a>
      )}
    </CommsContext.Provider>
  );
}
