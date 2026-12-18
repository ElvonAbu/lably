import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useComms } from "../comms/commsContext";
import { estimateMos } from "../comms/pcTap";
import { getCallHistory, getConversation, getMyJobs, getProviders, postQuality } from "../api/commsApi";
import { apiClient } from "../api/apiClient";
import ChatPanel from "../comms/ChatPanel";
import { DEV_TOOLS } from "../devTools";
import AlertsPanel from "../comms/AlertsPanel";

/**
 * /call-test  (DEV ONLY)  Audio quality lab: pick a provider, call, read the numbers, rate it, compare.
 * The CALLER's choice is used by both sides, so you switch providers by changing the chip before pressing Call.
 */
const COLORS = { livekit: "#2563eb", daily: "#0d9488", agora: "#d97706" };
const grade = (v, good, ok) => (v == null ? "#9aa0a6" : v <= good ? "#1e9e57" : v <= ok ? "#e0a100" : "#d93025");
const n = (v, d = 0) => (v == null || Number.isNaN(v) ? "-" : Number(v).toFixed(d));
const avg = (a) => {
  const v = a.filter((x) => x != null && !Number.isNaN(x));
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};

const card = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 12 };

function Stat({ label, value, unit, color, hint }) {
  return (
    <div style={card}>
      <div style={{ fontSize: 12, color: "#6b7280" }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 700, color }}>
        {value}
        <span style={{ fontSize: 13, fontWeight: 400, marginLeft: 4 }}>{unit}</span>
      </div>
      <div style={{ fontSize: 11, color: "#9aa0a6" }}>{hint}</div>
    </div>
  );
}

function Bar({ label, v }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ fontSize: 12, color: "#6b7280" }}>{label}</div>
      <div style={{ height: 10, background: "#eef0f2", borderRadius: 6, overflow: "hidden" }}>
        <div style={{ width: `${Math.min(100, Math.round((v || 0) * 140))}%`, height: "100%", background: "#4f46e5", transition: "width .2s" }} />
      </div>
    </div>
  );
}

const sideLine = (q) =>
  q ? `MOS ${n(q.mos, 2)} · rtt ${n(q.rttMs)}ms · jitter ${n(q.jitterMs, 1)}ms · loss ${n(q.lossPct, 2)}% · ${n(q.inKbps, 0)}kbps` : "no stats";

export default function CallTest() {
  const [params] = useSearchParams();
  const [jobId, setJobId] = useState(params.get("job") || "");
  const [history, setHistory] = useState([]);
  const [msg, setMsg] = useState("");
  const [chatOpen, setChatOpen] = useState(false);
  const [otherEmail, setOtherEmail] = useState("");
  const [setupMsg, setSetupMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [myRole, setMyRole] = useState("");
  const [providers, setProviders] = useState([]);
  const [provider, setProvider] = useState("");
  const [rated, setRated] = useState("");
  const [myJobs, setMyJobs] = useState([]);
  const [autoEnd, setAutoEnd] = useState(60); // seconds; saves free minutes during tests
  const { call, startCall, hangup, muted, toggleMute, socketState, debugLog, liveStats, lastCall, connectedAt } = useComms();

  const createTestJob = async () => {
    setBusy(true);
    setSetupMsg("");
    try {
      const r = await apiClient("/comms-dev/quick-test", { method: "POST", body: JSON.stringify({ scientistEmail: otherEmail }) });
      setJobId(r.jobId);
      setSetupMsg("Test job created. Now open the link below on the OTHER device (logged in as the second account).");
    } catch (e) {
      setSetupMsg(e.message || "Couldn't create the test job");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    getProviders()
      .then((r) => {
        setProviders(r.providers);
        setProvider((p) => p || r.default);
      })
      .catch(() => {});
  }, []);

  // jobs you can call on (so a phone with no address bar never has to type an id)
  const loadJobs = () =>
    getMyJobs()
      .then((r) => {
        setMyJobs(r.jobs);
        setJobId((cur) => cur || r.jobs[0]?.id || "");
      })
      .catch(() => setMyJobs([]));
  useEffect(() => {
    loadJobs();
  }, []);

  useEffect(() => {
    if (!jobId || jobId.length < 20) {
      setMyRole("");
      return;
    }
    getConversation(jobId).then((c) => setMyRole(c.role)).catch(() => setMyRole("not part of this job"));
  }, [jobId]);

  // end test calls automatically so they do not burn the free minutes
  useEffect(() => {
    if (!autoEnd || !connectedAt || call?.status !== "connected") return undefined;
    const t = setTimeout(() => hangup("Test call ended automatically"), Math.max(0, autoEnd * 1000 - (Date.now() - connectedAt)));
    return () => clearTimeout(t);
  }, [autoEnd, connectedAt, call?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  const jobOk = jobId && jobId.length > 20;
  useEffect(() => {
    if (!jobOk) return undefined;
    const load = () => getCallHistory(jobId).then((r) => setHistory(r.calls)).catch(() => setHistory([]));
    load();
    const t = setTimeout(load, 4000); // the other side posts its numbers a moment after hanging up
    return () => clearTimeout(t);
  }, [jobId, jobOk, call?.status, lastCall?.callId]);

  if (!DEV_TOOLS) return null;

  const s = liveStats;
  const liveMos = s ? estimateMos(s.rttMs, s.jitterMs, s.lossPct) : null;
  const good = s && s.lossPct != null && s.lossPct < 2 && s.jitterMs < 30 && (s.rttMs == null || s.rttMs < 150);

  // average per provider across every side that reported
  const byProvider = {};
  history.forEach((h) => {
    ["caller", "callee"].forEach((side) => {
      const q = h.quality?.[side];
      const rate = h.quality?.[`rating_${side}`];
      if (!q && !rate) return;
      const b = (byProvider[h.provider] = byProvider[h.provider] || { mos: [], rtt: [], jit: [], loss: [], rate: [], n: 0 });
      if (q) {
        b.mos.push(q.mos); b.rtt.push(q.rttMs); b.jit.push(q.jitterMs); b.loss.push(q.lossPct); b.n += 1;
      }
      if (rate) b.rate.push(rate);
    });
  });

  const rate = async (v) => {
    await postQuality(lastCall.callId, { rating: v }).catch(() => {});
    setRated(`Saved ${v}/5 for the ${lastCall.provider} call`);
    getCallHistory(jobId).then((r) => setHistory(r.calls)).catch(() => {});
  };

  return (
    <div style={{ position: "fixed", inset: 0, overflow: "auto", background: "#f6f7f9", padding: 16, zIndex: 50, fontFamily: "system-ui" }}>
      <a href="/location-search" style={{ fontSize: 13, color: "#4f46e5", textDecoration: "none", fontWeight: 600 }}>← Back to the app</a>
      <h2 style={{ margin: "4px 0 4px" }}>LABLY call quality lab</h2>
      <p style={{ margin: "0 0 12px", color: "#6b7280", fontSize: 13 }}>Dev only. Compare LiveKit, Daily and Agora on the same job.</p>

      <AlertsPanel />

      <div style={{ ...card, marginBottom: 12 }}>
        <strong>Step 1: make a test job</strong>
        <p style={{ margin: "4px 0 8px", fontSize: 13, color: "#6b7280" }}>You are the patient. Type the email of your SECOND account; it becomes the scientist.</p>
        <input value={otherEmail} onChange={(e) => setOtherEmail(e.target.value)} placeholder="second-account@email.com" type="email"
          style={{ width: "100%", padding: 12, borderRadius: 10, border: "1px solid #d1d5db", boxSizing: "border-box" }} />
        <button disabled={!otherEmail || busy} onClick={createTestJob}
          style={{ marginTop: 8, width: "100%", padding: 12, borderRadius: 10, border: 0, background: "#4f46e5", color: "#fff", fontWeight: 600 }}>
          {busy ? "Creating…" : "Create test job"}
        </button>
        {setupMsg && <p style={{ fontSize: 13 }}>{setupMsg}</p>}
        {jobOk && (
          <p style={{ fontSize: 12, wordBreak: "break-all", background: "#f3f4f6", padding: 8, borderRadius: 8 }}>
            Open on the other device:<br />
            <strong>{`${window.location.origin}/call-test?job=${jobId}`}</strong>
          </p>
        )}
      </div>

      <strong>Step 2: pick a provider, then call</strong>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, margin: "8px 0" }}>
        {providers.map((p) => (
          <button key={p.id} disabled={!p.configured || !!call} onClick={() => setProvider(p.id)}
            style={{
              padding: 12, borderRadius: 10, fontWeight: 600, textAlign: "left",
              border: provider === p.id ? `2px solid ${COLORS[p.id]}` : "1px solid #d1d5db",
              background: provider === p.id ? `${COLORS[p.id]}14` : "#fff", color: p.configured ? "#111" : "#9aa0a6",
            }}>
            {p.label}
            <div style={{ fontSize: 11, fontWeight: 400 }}>{p.configured ? "ready" : p.note || "no keys yet"}</div>
            {p.budgetMinutes ? (
              <div style={{ fontSize: 11, fontWeight: 400, color: p.usedMinutes >= p.budgetMinutes * 0.8 ? "#d97706" : "#6b7280" }}>
                {p.usedMinutes}/{p.budgetMinutes} min this month{p.overBudget ? " · near limit" : ""}
              </div>
            ) : null}
          </button>
        ))}
      </div>

      <div style={{ margin: "0 0 8px" }}>
        <div style={{ fontSize: 12, color: "#6b7280", marginBottom: 4 }}>Your matched jobs (tap one; the newest is picked for you)</div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {myJobs.map((j) => (
            <button key={j.id} onClick={() => setJobId(j.id)}
              style={{ padding: "8px 10px", borderRadius: 999, fontSize: 12, fontWeight: 600, border: jobId === j.id ? "2px solid #4f46e5" : "1px solid #d1d5db", background: "#fff" }}>
              {j.role} · …{j.id.slice(-6)}
            </button>
          ))}
          <button onClick={loadJobs} style={{ padding: "8px 10px", borderRadius: 999, fontSize: 12, border: "1px solid #d1d5db", background: "#f3f4f6" }}>Refresh</button>
        </div>
        {myJobs.length === 0 && <div style={{ fontSize: 12, color: "#9aa0a6", marginTop: 4 }}>No matched jobs yet. On the other device, make a test job for this account's email, then tap Refresh.</div>}
      </div>

      <label style={{ display: "block", fontSize: 12, color: "#6b7280", margin: "0 0 8px" }}>
        End test calls automatically after{" "}
        <select value={autoEnd} onChange={(e) => setAutoEnd(Number(e.target.value))} style={{ padding: 4, borderRadius: 6 }}>
          <option value={30}>30 seconds</option>
          <option value={60}>60 seconds</option>
          <option value={120}>2 minutes</option>
          <option value={0}>never</option>
        </select>
      </label>

      <input value={jobId} onChange={(e) => setJobId(e.target.value.trim())} placeholder="Matched job id"
        style={{ width: "100%", padding: 12, borderRadius: 10, border: "1px solid #d1d5db", boxSizing: "border-box" }} />

      <div style={{ display: "flex", gap: 8, margin: "12px 0" }}>
        <button disabled={!jobId || !!call || !provider} onClick={() => startCall(jobId, provider).then(() => setMsg(""))}
          style={{ flex: 1, padding: 12, borderRadius: 10, border: 0, background: "#1e9e57", color: "#fff", fontWeight: 600 }}>Call</button>
        <button disabled={!jobId} onClick={() => setChatOpen(true)} style={{ flex: 1, padding: 12, borderRadius: 10, border: "1px solid #d1d5db", background: "#fff" }}>Chat</button>
        <button disabled={!call} onClick={toggleMute} style={{ flex: 1, padding: 12, borderRadius: 10, border: "1px solid #d1d5db", background: "#fff" }}>{muted ? "Unmute" : "Mute"}</button>
        <button disabled={!call} onClick={hangup} style={{ flex: 1, padding: 12, borderRadius: 10, border: 0, background: "#d93025", color: "#fff", fontWeight: 600 }}>End</button>
      </div>
      {msg && <p>{msg}</p>}
      <p style={{ fontSize: 13, margin: "0 0 4px" }}>
        You are the: <strong>{myRole || "-"}</strong> · Realtime:{" "}
        <strong style={{ color: socketState.connected ? "#1e9e57" : "#d93025" }}>
          {socketState.connected ? `connected (${socketState.transport})` : "NOT connected (using backup polling)"}
        </strong>
      </p>
      <p style={{ fontSize: 13 }}>State: <strong>{call?.status || "idle"}</strong> {call?.provider ? `· via ${call.provider}` : ""} {call?.otherName ? `· ${call.otherName}` : ""}</p>

      {s ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <Stat label="Round trip to server" value={n(s.rttMs)} unit="ms" color={grade(s.rttMs, 150, 300)} hint="target < 150" />
            <Stat label="Jitter" value={n(s.jitterMs, 1)} unit="ms" color={grade(s.jitterMs, 30, 60)} hint="target < 30" />
            <Stat label="Packet loss (total)" value={n(s.lossPct, 2)} unit="%" color={grade(s.lossPct, 2, 5)} hint="target < 2" />
            <Stat label="Est. quality (MOS)" value={n(liveMos, 2)} unit="/ 4.5" color={liveMos >= 4 ? "#1e9e57" : liveMos >= 3.5 ? "#e0a100" : "#d93025"} hint="estimate, not a listening test" />
            <Stat label="Incoming bitrate" value={n(s.inKbps, 1)} unit="kbps" color="#374151" hint="speech ~20-40" />
            <Stat label="Audio glitches hidden" value={n(s.concealPct, 1)} unit="%" color={grade(s.concealPct, 3, 8)} hint="lower is better" />
          </div>
          <Bar label="Your mic level" v={s.outLevel} />
          <Bar label="Their voice level" v={s.inLevel} />
          <p style={{ marginTop: 14, fontWeight: 600, color: good ? "#1e9e57" : "#6b7280" }}>
            {good ? "Quality looks good for voice" : "Watch the amber/red numbers"}
          </p>
        </>
      ) : (
        <p style={{ color: "#9aa0a6" }}>Live numbers appear once a call is connected.</p>
      )}

      {lastCall && !call && (
        <div style={{ ...card, marginTop: 12 }}>
          <strong>How did the {lastCall.provider} call SOUND to you?</strong>
          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
            {[1, 2, 3, 4, 5].map((v) => (
              <button key={v} onClick={() => rate(v)} style={{ flex: 1, padding: 12, borderRadius: 10, border: "1px solid #d1d5db", background: "#fff", fontWeight: 600 }}>{v}</button>
            ))}
          </div>
          <div style={{ fontSize: 11, color: "#9aa0a6", marginTop: 4 }}>1 = unusable, 5 = like being in the same room</div>
          {rated && <p style={{ fontSize: 13 }}>{rated}</p>}
        </div>
      )}

      <h3 style={{ marginTop: 20 }}>Provider comparison (this job)</h3>
      {Object.keys(byProvider).length === 0 && <p style={{ color: "#9aa0a6", fontSize: 13 }}>Make a call with each provider to fill this in.</p>}
      {Object.keys(byProvider).length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", fontSize: 12, borderCollapse: "collapse" }}>
            <thead>
              <tr style={{ textAlign: "left", color: "#6b7280" }}>
                <th>Provider</th><th>Reports</th><th>MOS</th><th>RTT ms</th><th>Jitter</th><th>Loss %</th><th>You rated</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(byProvider).map(([id, b]) => (
                <tr key={id} style={{ borderTop: "1px solid #e5e7eb" }}>
                  <td style={{ color: COLORS[id], fontWeight: 700 }}>{id}</td>
                  <td>{b.n}</td><td>{n(avg(b.mos), 2)}</td><td>{n(avg(b.rtt))}</td><td>{n(avg(b.jit), 1)}</td><td>{n(avg(b.loss), 2)}</td><td>{n(avg(b.rate), 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3 style={{ marginTop: 20 }}>Calls on this job</h3>
      {history.length === 0 && <p style={{ color: "#9aa0a6", fontSize: 13 }}>No calls yet.</p>}
      {history.map((h) => (
        <div key={h.callId} style={{ fontSize: 12, padding: "8px 0", borderBottom: "1px solid #e5e7eb" }}>
          <span style={{ color: COLORS[h.provider], fontWeight: 700 }}>{h.provider}</span> · {h.callerRole} → {h.calleeRole} · <strong>{h.status}</strong>
          {h.durationSec != null ? ` · ${h.durationSec}s` : ""} {h.endReason ? `· ${h.endReason}` : ""}
          {["caller", "callee"].map((side) =>
            h.quality?.[side] || h.quality?.[`rating_${side}`] ? (
              <div key={side} style={{ color: "#6b7280" }}>
                {side}: {sideLine(h.quality[side])}{h.quality[`rating_${side}`] ? ` · rated ${h.quality[`rating_${side}`]}/5` : ""}
              </div>
            ) : null
          )}
        </div>
      ))}

      <h3 style={{ marginTop: 20 }}>Debug log</h3>
      <button onClick={() => navigator.clipboard?.writeText(debugLog.join("\n")).then(() => setMsg("Log copied"))}
        style={{ padding: "8px 12px", borderRadius: 8, border: "1px solid #d1d5db", background: "#fff", marginBottom: 6 }}>Copy log</button>
      <pre style={{ fontSize: 11, background: "#111827", color: "#d1d5db", padding: 10, borderRadius: 10, maxHeight: 220, overflow: "auto", whiteSpace: "pre-wrap" }}>
        {debugLog.length ? debugLog.join("\n") : "(nothing yet)"}
      </pre>

      {chatOpen && jobId && <ChatPanel jobId={jobId} onClose={() => setChatOpen(false)} />}
    </div>
  );
}
