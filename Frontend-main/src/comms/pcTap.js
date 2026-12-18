/**
 * comms/pcTap.js: provider-independent audio quality measurement.
 * It remembers every RTCPeerConnection the browser opens (whichever SDK opens it) and reads the
 * standard WebRTC stats from them, so LiveKit / Daily / Agora are measured the SAME way.
 * IMPORTANT: imported first in main.jsx so it is installed before any SDK loads.
 */
const pcs = new Set();

if (typeof window !== "undefined" && !window.__lablyPcTap) {
  window.__lablyPcTap = true;
  ["RTCPeerConnection", "webkitRTCPeerConnection"].forEach((name) => {
    const Orig = window[name];
    if (!Orig) return;
    // a real subclass: instanceof, subclassing and static methods keep working for every SDK
    class Tapped extends Orig {
      constructor(...args) {
        super(...args);
        pcs.add(this);
        this.addEventListener("connectionstatechange", () => {
          if (this.connectionState === "closed") pcs.delete(this);
        });
      }
    }
    window[name] = Tapped;
  });
}

let prev = null;
export const resetSampler = () => {
  prev = null;
};

/** One sample (call about once per second while connected). */
export async function sampleStats() {
  const out = {
    rttMs: null, jitterMs: null, lossPct: null, inKbps: null, outKbps: null,
    concealPct: null, inLevel: null, outLevel: null, connections: 0,
    codec: null, relay: null, networkType: null,
  };
  let inBytes = 0;
  let outBytes = 0;
  let pairRtt = null;
  let rrRtt = null;

  for (const pc of pcs) {
    if (pc.connectionState === "closed") continue;
    let rep;
    try {
      rep = await pc.getStats();
    } catch {
      continue;
    }
    out.connections += 1;
    const byId = {};
    rep.forEach((r) => {
      byId[r.id] = r;
    });
    rep.forEach((r) => {
      const audio = r.kind === "audio" || r.mediaType === "audio";
      if (r.type === "inbound-rtp" && audio) {
        out.jitterMs = (r.jitter || 0) * 1000;
        const lost = r.packetsLost || 0;
        const got = r.packetsReceived || 0;
        out.lossPct = lost + got > 0 ? (Math.max(0, lost) / (lost + got)) * 100 : 0;
        inBytes += r.bytesReceived || 0;
        if (r.totalSamplesReceived > 0) out.concealPct = (Math.max(0, (r.concealedSamples || 0) - (r.silentConcealedSamples || 0)) / r.totalSamplesReceived) * 100; // silent fill-in (the other person quiet / no packets sent) is not a fault
        if (r.audioLevel != null) out.inLevel = r.audioLevel;
        if (r.codecId && byId[r.codecId]?.mimeType) out.codec = byId[r.codecId].mimeType.replace("audio/", "");
        // packets that arrived too late to be played (late = network / server path, not the device)
        if (r.packetsDiscarded != null && got + r.packetsDiscarded > 0) out.discardedPct = (r.packetsDiscarded / (got + r.packetsDiscarded)) * 100;
        // how long the phone/laptop holds audio back before playing it (a big number = it is struggling with late packets)
        if (r.jitterBufferEmittedCount > 0) out.jbMs = (r.jitterBufferDelay / r.jitterBufferEmittedCount) * 1000;
      } else if (r.type === "outbound-rtp" && audio) {
        outBytes += r.bytesSent || 0;
      } else if (r.type === "remote-inbound-rtp" && audio && r.roundTripTime != null) {
        rrRtt = r.roundTripTime * 1000;
        // how the OTHER side is receiving ME (tells which direction is weak)
        if (r.jitter != null) out.theirJitterMs = r.jitter * 1000;
        if (r.fractionLost != null) out.theirLossPct = r.fractionLost * 100;
      } else if (r.type === "candidate-pair" && r.state === "succeeded" && (r.nominated || r.selected) && r.currentRoundTripTime != null) {
        pairRtt = r.currentRoundTripTime * 1000;
        const local = byId[r.localCandidateId];
        if (local) {
          out.relay = local.candidateType === "relay";
          out.networkType = local.networkType || null;
        }
      } else if (r.type === "media-source" && audio && r.audioLevel != null) {
        out.outLevel = r.audioLevel;
      }
    });
  }

  out.rttMs = pairRtt ?? rrRtt; // transport round trip to the provider's server
  const now = performance.now();
  if (prev) {
    const dt = now - prev.t;
    if (dt > 0 && inBytes >= prev.inBytes) out.inKbps = ((inBytes - prev.inBytes) * 8) / dt;
    if (dt > 0 && outBytes >= prev.outBytes) out.outKbps = ((outBytes - prev.outBytes) * 8) / dt;
  }
  prev = { t: now, inBytes, outBytes };
  return out.connections ? out : null;
}

/** Simple ITU-style estimate (E-model) of call quality, 1 to 4.5. An ESTIMATE, not a listening test. */
export function estimateMos(rttMs, jitterMs, lossPct) {
  const latency = (rttMs ?? 100) / 2 + (jitterMs ?? 0) * 2 + 10;
  let r = latency < 160 ? 93.2 - latency / 40 : 93.2 - (latency - 120) / 10;
  r -= (lossPct ?? 0) * 2.5;
  r = Math.max(0, Math.min(100, r));
  const mos = 1 + 0.035 * r + 7e-6 * r * (r - 60) * (100 - r);
  return Math.max(1, Math.min(4.5, mos));
}

const avg = (a) => {
  const v = a.filter((x) => x != null && !Number.isNaN(x));
  return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
};

/** Collects samples during a call and summarises them at the end. */
const silentPct = (arr) => (arr.length ? Math.round((100 * arr.filter((v) => v < 0.005).length) / arr.length) : null);

export function createRecorder() {
  const s = { jb: [], outK: [], discarded: null, theirJit: [], theirLoss: [], rtt: [], jit: [], kbps: [], inLvl: [], outLvl: [], loss: null, conceal: null, n: 0, codec: null, relay: null, networkType: null };
  return {
    add(x) {
      s.n += 1;
      s.rtt.push(x.rttMs);
      s.jit.push(x.jitterMs);
      if (x.inKbps) s.kbps.push(x.inKbps);
      if (x.lossPct != null) s.loss = x.lossPct; // cumulative, so the last value is the call total
      if (x.concealPct != null) s.conceal = x.concealPct;
      if (x.jbMs != null) s.jb.push(x.jbMs);
      if (x.outKbps != null) s.outK.push(x.outKbps);
      if (x.discardedPct != null) s.discarded = x.discardedPct;
      if (x.theirJitterMs != null) s.theirJit.push(x.theirJitterMs);
      if (x.theirLossPct != null) s.theirLoss.push(x.theirLossPct);
      if (x.inLevel != null) s.inLvl.push(x.inLevel);
      if (x.outLevel != null) s.outLvl.push(x.outLevel);
      if (x.codec) s.codec = x.codec;
      if (x.relay != null) s.relay = x.relay;
      if (x.networkType) s.networkType = x.networkType;
    },
    count: () => s.n,
    summary() {
      const rttMs = avg(s.rtt);
      const jitterMs = avg(s.jit);
      return {
        samples: s.n, rttMs, jitterMs, lossPct: s.loss, inKbps: avg(s.kbps), concealPct: s.conceal,
        mos: estimateMos(rttMs, jitterMs, s.loss),
        codec: s.codec, relay: s.relay, networkType: s.networkType,
        inLevel: avg(s.inLvl), outLevel: avg(s.outLvl),
        // share of the call where nothing at all came in / went out (0 = never silent, 100 = silent the whole call)
        inSilentPct: silentPct(s.inLvl), outSilentPct: silentPct(s.outLvl),
        theirJitterMs: avg(s.theirJit), theirLossPct: avg(s.theirLoss),
        jbMs: avg(s.jb), outKbps: avg(s.outK), discardedPct: s.discarded,
      };
    },
  };
}

/**
 * Says WHY a call may have sounded bad, from what was measured. `mic` = the settings the phone gave the
 * microphone (track.getSettings()). Returns { verdict, reasons[] }.
 */
export function diagnose(sum, mic, extra = {}) {
  const r = [];
  // "patched" counts the gaps where no packets arrive, and nothing is sent while the other person is quiet:
  // when the two numbers match, the patching is just their silence, not a fault
  const quietExplains = sum.inSilentPct != null && sum.concealPct != null && sum.concealPct <= sum.inSilentPct + 8;
  const heardNothing = sum.inSilentPct != null && sum.inSilentPct >= 90;
  const saidNothing = sum.outSilentPct != null && sum.outSilentPct >= 90;

  // silence first: it explains "terrible audio" better than any network number
  if (heardNothing) {
    r.push(`you heard no sound for ${sum.inSilentPct}% of the call: the other person was quiet, or their microphone was muted / blocked${sum.codec ? "" : " (no audio from them ever arrived)"}. If "Tap to turn on call audio" showed, tapping it was needed`);
  } else if (sum.inSilentPct != null && sum.inSilentPct >= 30) {
    r.push(`no sound came from the other side for ${sum.inSilentPct}% of the call (they were quiet, or their microphone dropped out)`);
  }
  if (saidNothing) {
    r.push(`your microphone picked up no sound for ${sum.outSilentPct}% of the call (you were quiet, or it was muted / blocked / the wrong input)`);
  } else if (sum.outSilentPct != null && sum.outSilentPct >= 30) {
    r.push(`your microphone picked up no sound for ${sum.outSilentPct}% of the call (quiet, or it dropped out)`);
  }
  if (extra.micMuteEvents > 0) r.push(`the phone muted your microphone ${extra.micMuteEvents} time(s) during the call (it does this when the app goes to the background or another sound takes over the audio)`);

  if (sum.theirJitterMs != null && sum.theirJitterMs > 40) r.push(`YOUR voice reaches them unevenly (jitter ${Math.round(sum.theirJitterMs)} ms): your upload connection is the weak link`);
  if (sum.theirLossPct != null && sum.theirLossPct > 3) r.push(`${sum.theirLossPct.toFixed(1)}% of YOUR voice is lost on the way to them: your upload connection is the weak link`);
  if (extra.joinMs > 6000) r.push(`joining the call took ${(extra.joinMs / 1000).toFixed(1)} s (slow network, or the call engine had to be downloaded first)`);

  if (sum.relay === true) r.push("the call went through a TURN relay (not a direct path): extra delay, and on TCP any loss shows up as stutter");

  const netFine = (sum.lossPct == null || sum.lossPct < 2) && (sum.jitterMs == null || sum.jitterMs < 30);
  if (sum.lossPct != null && sum.lossPct > 3) r.push(`packet loss is high (${sum.lossPct.toFixed(1)}%): the connection drops audio`);
  if (sum.concealPct != null && sum.concealPct > 8 && !quietExplains) {
    r.push(netFine
      ? `${sum.concealPct.toFixed(0)}% of the sound was patched up even though the network looked fine: this phone / browser could not play the sound smoothly (busy phone, battery saver, another app using the audio, or the other side's microphone stuttering)`
      : `${sum.concealPct.toFixed(0)}% of the sound had to be patched up: broken-up audio from a weak connection`);
  }
  if (sum.jitterMs != null && sum.jitterMs > 40) r.push(`jitter is high (${Math.round(sum.jitterMs)} ms): uneven delivery, crackly or choppy sound`);
  if (sum.rttMs != null && sum.rttMs > 400) r.push(`delay is high (${Math.round(sum.rttMs)} ms): the call server is far or the network is slow`);
  if (sum.inKbps != null && sum.inKbps > 0 && sum.inKbps < 12) r.push(`very little audio data is arriving (${sum.inKbps.toFixed(0)} kbps)`);
  if (mic?.sampleRate && mic.sampleRate <= 16000) r.push(`the microphone captured at ${mic.sampleRate / 1000} kHz (telephone quality): the phone's voice processing makes the sound muffled. Try ?audio=raw or ?audio=echo`);
  if (!heardNothing && !saidNothing) {
    if (sum.outLevel != null && sum.outLevel < 0.01) r.push("your microphone level was low (they hear you quietly)");
    if (sum.inLevel != null && sum.inLevel < 0.01) r.push("the incoming voice level was low (their microphone, or the volume)");
  }
  if (!r.length) r.push("network, levels and silence all look fine: if it still sounded bad, the cause is the earpiece / speaker or the phone's voice processing (compare ?audio=raw)");
  return { verdict: r[0], reasons: r };
}
