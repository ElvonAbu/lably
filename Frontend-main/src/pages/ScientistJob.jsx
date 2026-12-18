import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import CommsProvider from "../comms/CommsProvider";
import { useComms } from "../comms/commsContext";
import ChatPanel from "../comms/ChatPanel";
import { closeSocket } from "../comms/socket";
import { getConversation, getProviders } from "../api/commsApi";
import { advanceBookingStep, sendScientistLocation } from "../api/bookingProgressApi";

/**
 * /scientist-job?job=<id>&t=<signed token>   (PUBLIC route, no app login)
 * Opened from the "Call or message the patient" button on the email-accept confirmation.
 * The signed token in the link is the scientist's credential (12 hours). Keep this page open to receive calls.
 * It also shows what the patient left (note + tests), whether payment is done, the two timeline buttons
 * (sample code, delivered to hub) and shares the scientist's live position so the patient can watch them arrive.
 */
const KEY = "lably_actor_token";
const box = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 14, padding: 16, marginBottom: 12 };
const btn = { width: "100%", padding: 14, marginTop: 8, borderRadius: 10, border: "1px solid #d1d5db", background: "#fff", fontWeight: 600, fontSize: 16 };

function Inner({ jobId }) {
  const { startCall, call, socketState, notice } = useComms();
  const [chatOpen, setChatOpen] = useState(false);
  const [info, setInfo] = useState(null);
  const [error, setError] = useState("");
  const [providers, setProviders] = useState([]);
  const [provider, setProvider] = useState("");
  const [busy, setBusy] = useState("");
  const [sharing, setSharing] = useState("starting"); // starting | on | blocked | off

  const refresh = useCallback(
    () =>
      getConversation(jobId)
        .then(setInfo)
        .catch((e) => setError(e?.message === "link_expired" ? "This link has expired. Open the email again." : "You are not matched to this job.")),
    [jobId]
  );

  useEffect(() => {
    refresh();
    getProviders()
      .then((r) => {
        setProviders(r.providers.filter((p) => p.configured));
        setProvider(r.default);
      })
      .catch(() => {});
    const t = setInterval(refresh, 5000); // payment / timeline changes show up by themselves
    return () => clearInterval(t);
  }, [jobId, refresh]);

  // share the live position while the booking is open
  const lastSent = useRef(0);
  useEffect(() => {
    if (!info?.active || !("geolocation" in navigator)) return undefined;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        setSharing("on");
        if (Date.now() - lastSent.current < 4000) return;
        lastSent.current = Date.now();
        sendScientistLocation(jobId, pos.coords.latitude, pos.coords.longitude).catch(() => {});
      },
      (err) => setSharing(err.code === 1 ? "blocked" : "off"),
      { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 }
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [info?.active, jobId]);

  const job = info?.job;
  const done = job?.progress?.done || {};
  const paymentWaiting = job?.progress?.paymentRequired && !done.payment;

  const step = async (name) => {
    setBusy(name);
    setError("");
    try {
      await advanceBookingStep(jobId, name);
      await refresh();
    } catch (e) {
      setError(
        { payment_pending: "The patient has not paid yet.", sample_code_first: "Issue the sample code first.", booking_not_active: "This booking has ended." }[e?.message] ||
          "Could not update. Try again."
      );
    }
    setBusy("");
  };

  return (
    <div style={{ maxWidth: 440, margin: "0 auto", padding: 20, fontFamily: "system-ui" }}>
      <h2 style={{ margin: "0 0 4px" }}>LABLY: your patient</h2>
      <p style={{ margin: "0 0 16px", color: "#6b7280", fontSize: 14 }}>Call or message the patient for this test. Keep this page open to receive calls.</p>

      {error && <div style={{ ...box, color: "#b91c1c" }}>{error}</div>}
      {info && !info.active && <div style={{ ...box, color: "#b91c1c" }}>This request has ended, so calls and chat are closed.</div>}

      {job && info.active && (
        <div style={box}>
          <strong>Booking</strong>
          {job.sampleId && <p style={{ margin: "6px 0 0", fontSize: 14 }}>Sample ID: {job.sampleId}</p>}
          {job.regNo && <p style={{ margin: "2px 0 0", fontSize: 14 }}>Reg no: {job.regNo}</p>}
          {job.tests.length > 0 && <p style={{ margin: "8px 0 0", fontSize: 14 }}>Tests: {job.tests.join(", ")}</p>}
          <p style={{ margin: "8px 0 0", fontSize: 14 }}>
            <strong>Note from the patient:</strong> {job.notes ? job.notes : <span style={{ color: "#6b7280" }}>none</span>}
          </p>
          <p style={{ margin: "8px 0 0", fontSize: 14, color: paymentWaiting ? "#b45309" : "#15803d" }}>
            {paymentWaiting ? "Waiting for the patient's payment. Do not set off yet." : "Payment received. You can go to the patient."}
          </p>
        </div>
      )}

      {info?.active && (
        <div style={box}>
          {providers.length > 1 && (
            <label style={{ display: "block", fontSize: 13, color: "#6b7280", marginBottom: 10 }}>
              Call provider
              <select value={provider} onChange={(e) => setProvider(e.target.value)} disabled={!!call}
                style={{ display: "block", width: "100%", padding: 10, marginTop: 4, borderRadius: 8, border: "1px solid #d1d5db" }}>
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>{p.label}</option>
                ))}
              </select>
            </label>
          )}
          <button disabled={!!call} onClick={() => startCall(jobId, provider)}
            style={{ width: "100%", padding: 14, borderRadius: 10, border: 0, background: "#16a34a", color: "#fff", fontWeight: 700, fontSize: 16 }}>
            Call patient
          </button>
          <button onClick={() => setChatOpen(true)} style={btn}>Message patient</button>
        </div>
      )}

      {job && info.active && (
        <div style={box}>
          <strong>Progress</strong>
          <button style={btn} disabled={Boolean(done.sample_code) || busy === "sample_code" || paymentWaiting} onClick={() => step("sample_code")}>
            {done.sample_code ? `Sample code issued: ${job.progress.sampleCode}` : "Sample collected: issue the code"}
          </button>
          <button style={btn} disabled={Boolean(done.hub) || !done.sample_code || busy === "hub"} onClick={() => step("hub")}>
            {done.hub ? "Delivered to the hub" : "Delivered to the hub"}
          </button>
        </div>
      )}

      <p style={{ fontSize: 12, color: "#6b7280" }}>
        Realtime:{" "}
        <strong style={{ color: socketState.connected ? "#16a34a" : "#d93025" }}>
          {socketState.connected ? "connected" : "not connected (checking every few seconds)"}
        </strong>
        {" · "}Your location:{" "}
        <strong style={{ color: sharing === "on" ? "#16a34a" : "#d93025" }}>
          {sharing === "on" ? "shared with the patient" : sharing === "blocked" ? "blocked: allow location so the patient can see you" : "starting…"}
        </strong>
      </p>
      {notice && <p style={{ fontSize: 13 }}>{notice}</p>}
      {chatOpen && <ChatPanel jobId={jobId} onClose={() => setChatOpen(false)} />}
    </div>
  );
}

export default function ScientistJob() {
  const [params] = useSearchParams();
  const jobId = params.get("job");
  const token = params.get("t") || sessionStorage.getItem(KEY);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    sessionStorage.setItem(KEY, token); // apiClient + the socket send this instead of an app login
    setReady(true);
    return () => {
      sessionStorage.removeItem(KEY);
      closeSocket();
    };
  }, [token]);

  if (!token || !jobId) return <p style={{ padding: 24, fontFamily: "system-ui" }}>This link is incomplete. Open it again from your email.</p>;
  if (!ready) return null;
  return (
    <CommsProvider>
      <Inner jobId={jobId} />
    </CommsProvider>
  );
}
