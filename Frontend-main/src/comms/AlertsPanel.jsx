import { useEffect, useState } from "react";
import { enablePush, getPushStatus, pushDiagnostics, sendTestPush, sendDeclarativeTest, showLocalTest } from "./push";

/** Dev panel on /call-test: shows every link of the alert chain and the exact reason when one breaks. */
const card = { background: "#fff", border: "1px solid #e5e7eb", borderRadius: 12, padding: 12, marginBottom: 12 };
const btn = { flex: 1, padding: 10, borderRadius: 10, border: "1px solid #d1d5db", background: "#fff", fontWeight: 600, fontSize: 13 };
const yes = (v) => (v ? "yes" : "no");

function nextStep(d, s) {
  if (!d) return "Checking…";
  if (d.ios && !d.standalone) return "You are in Safari. Open LABLY from the Home Screen icon, log in there, and come back to this page.";
  if (d.permission === "denied") return "Notifications are blocked. iPhone Settings > Notifications > LABLY > Allow.";
  if (d.permission !== "granted") return "Tap Turn on alerts and choose Allow.";
  if (!d.subscription) return "This device is not subscribed yet. Tap Turn on alerts again.";
  if (s?.error) return `Server problem: ${s.error}`;
  if (s && !s.configured) return "The server has no push keys (VAPID_*) in lablybackend/.env.";
  if (s && s.packageInstalled === false) return `The server cannot send: ${s.problem || "web-push package missing"}. Run npm install in lablybackend and restart.`;
  if (s && s.devices.length === 0) return "The server has no device for this login. Tap Turn on alerts again (inside the Home Screen app).";
  if (s?.subjectIsPlaceholder) return "Set a real email in VAPID_SUBJECT (lablybackend/.env) and restart: Apple can refuse the placeholder.";
  return "Everything looks right. Tap Send now. If a result says sent but nothing appears: iPhone Settings > Notifications > LABLY, and turn off Focus / Do Not Disturb.";
}

export default function AlertsPanel() {
  const [diag, setDiag] = useState(null);
  const [server, setServer] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setDiag(await pushDiagnostics().catch(() => null));
    setServer(await getPushStatus().catch((e) => ({ error: e?.message || "unreachable" })));
  };
  useEffect(() => {
    refresh();
  }, []);

  const run = async (fn) => {
    setBusy(true);
    setMsg("");
    try {
      setMsg((await fn()) || "");
    } catch (e) {
      setMsg(`Failed: ${e?.message || e}`);
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const last = server?.lastSend;
  return (
    <div style={card}>
      <strong>Alerts when the app is closed</strong>
      <div style={{ fontSize: 12, color: "#374151", margin: "8px 0", lineHeight: 1.6 }}>
        <div><b>This phone:</b> opened from Home Screen: {diag ? yes(diag.standalone) : "-"} · permission: {diag?.permission || "-"} · service worker: {diag?.worker || "-"} · subscribed: {diag?.subscription || "no"}</div>
        <div><b>Server:</b> keys: {server ? yes(server.configured) : "-"} · web-push installed: {server?.packageInstalled == null ? "-" : yes(server.packageInstalled)} · your devices: {server?.devices ? server.devices.map((x) => x.host).join(", ") || "none" : "-"}</div>
        {last && (
          <div>
            <b>Last send:</b> {last.type} at {new Date(last.at).toLocaleTimeString()}:{" "}
            {last.results.length ? last.results.map((r) => (r.ok ? `${r.host} accepted` : `${r.host} REFUSED ${r.status || ""} ${r.error}`)).join(" | ") : "no devices"}
          </div>
        )}
      </div>
      <p style={{ margin: "0 0 8px", fontSize: 13, fontWeight: 600, color: "#4f46e5" }}>Next step: {nextStep(diag, server)}</p>

      <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
        <button disabled={busy} style={btn} onClick={() => run(async () => { await enablePush(); return "Alerts are on for this device."; })}>Turn on alerts</button>
        <button disabled={busy} style={btn} onClick={() => run(async () => { await showLocalTest(); return "Sent from the phone itself: did a banner appear?"; })}>Local test</button>
      </div>
      <div style={{ display: "flex", gap: 6 }}>
        <button disabled={busy} style={{ ...btn, background: "#4f46e5", color: "#fff", border: 0 }}
          onClick={() => run(async () => {
            const r = await sendTestPush(0);
            return r.ok ? "The push service accepted it. It should appear now." : `Refused: ${r.results.map((x) => `${x.host} ${x.status || ""} ${x.error}`).join(" | ")}`;
          })}>Send now</button>
        <button disabled={busy} style={btn}
          onClick={() => run(async () => { const r = await sendTestPush(10); return `Scheduled for ${r.delaySec}s. Close the app and lock the phone, then tap Refresh later.`; })}>Send in 10 s</button>
        <button disabled={busy} style={btn} onClick={() => run(async () => "Refreshed.")}>Refresh</button>
      </div>
      <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #e5e7eb" }}>
        <strong style={{ fontSize: 13 }}>Declarative Web Push and badges (iPhone, iOS 18.4+)</strong>
        <p style={{ fontSize: 12, color: "#374151", margin: "4px 0 8px", lineHeight: 1.5 }}>
          Lock the phone and close LABLY first, then tap a button. Declarative: the body says "Shown by iOS itself". If it ends with "shown by LABLY's service worker", your iPhone used the old way.
        </p>
        <div style={{ display: "flex", gap: 6, marginBottom: 6 }}>
          {[["plain", "Declarative"], ["badge", "Declarative + badge 3"], ["clear", "Clear badge"]].map(([v, label]) => (
            <button key={v} disabled={busy} style={btn}
              onClick={() => run(async () => { const r = await sendDeclarativeTest(v); return r.ok ? `${label}: accepted by the push service.` : `Refused: ${r.results.map((x) => `${x.host} ${x.status || ""} ${x.error}`).join(" | ")}`; })}>{label}</button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          {[["sw-badge", "Badge 3 (service worker)"], ["sw-clear", "Clear (service worker)"]].map(([v, label]) => (
            <button key={v} disabled={busy} style={btn}
              onClick={() => run(async () => { const r = await sendDeclarativeTest(v); return r.ok ? `${label}: accepted by the push service.` : `Refused: ${r.results.map((x) => `${x.host} ${x.status || ""} ${x.error}`).join(" | ")}`; })}>{label}</button>
          ))}
        </div>
      </div>
      {msg && <p style={{ fontSize: 13, marginBottom: 0 }}>{msg}</p>}
    </div>
  );
}
