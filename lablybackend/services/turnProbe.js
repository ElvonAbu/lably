/**
 * services/turnProbe.js: does the TURN server accept our login? (used for the "TURN Connected" line at startup)
 *
 * It does what a phone does before relaying audio, and stops there:
 *   1. ask for a relay address without a login      -> server answers 401 + realm + nonce
 *   2. ask again WITH the login                      -> server answers "allocated" = the login works
 *   3. give the relay address straight back (Refresh, lifetime 0)
 * That is three small packets each way (a few hundred bytes in total). NO audio goes through the relay, so it
 * costs nothing from the free allowance of the TURN provider. The try order is UDP, then TCP, then TLS.
 *
 * (STUN / TURN messages: RFC 5389 and RFC 5766. Nothing to install: it uses Node's own dgram / net / tls.)
 */
import crypto from "node:crypto";
import dgram from "node:dgram";
import dns from "node:dns/promises";
import net from "node:net";
import tls from "node:tls";

const COOKIE = 0x2112a442;
const TYPE = { ALLOCATE: 0x0003, ALLOCATE_OK: 0x0103, ALLOCATE_ERR: 0x0113, REFRESH: 0x0004 };
const ATTR = { USERNAME: 0x0006, INTEGRITY: 0x0008, ERROR: 0x0009, REALM: 0x0014, NONCE: 0x0015, LIFETIME: 0x000d, TRANSPORT: 0x0019 };
const STEP_TIMEOUT_MS = 3000;

const pad4 = (n) => (4 - (n % 4)) % 4;
const attr = (type, value) => {
  const h = Buffer.alloc(4);
  h.writeUInt16BE(type, 0);
  h.writeUInt16BE(value.length, 2);
  return Buffer.concat([h, value, Buffer.alloc(pad4(value.length))]);
};
const header = (type, length, txid) => {
  const h = Buffer.alloc(20);
  h.writeUInt16BE(type, 0);
  h.writeUInt16BE(length, 2);
  h.writeUInt32BE(COOKIE, 4);
  txid.copy(h, 8);
  return h;
};

/** One STUN message. With `key`, MESSAGE-INTEGRITY is added (HMAC-SHA1 over the message, length field counting that attribute). */
export function buildMessage({ type, attrs = [], txid = crypto.randomBytes(12), key = null }) {
  const body = Buffer.concat(attrs);
  if (!key) return { msg: Buffer.concat([header(type, body.length, txid), body]), txid };
  const head = header(type, body.length + 24, txid);
  const mac = crypto.createHmac("sha1", key).update(Buffer.concat([head, body])).digest();
  return { msg: Buffer.concat([head, body, attr(ATTR.INTEGRITY, mac)]), txid };
}

function parse(buf) {
  if (buf.length < 20 || buf.readUInt32BE(4) !== COOKIE) return null;
  const len = buf.readUInt16BE(2);
  const out = { type: buf.readUInt16BE(0), txid: buf.subarray(8, 20), attrs: {} };
  let i = 20;
  while (i + 4 <= 20 + len && i + 4 <= buf.length) {
    const t = buf.readUInt16BE(i);
    const l = buf.readUInt16BE(i + 2);
    out.attrs[t] = buf.subarray(i + 4, i + 4 + l);
    i += 4 + l + pad4(l);
  }
  return out;
}
const errorCode = (p) => (p.attrs[ATTR.ERROR] ? (p.attrs[ATTR.ERROR][2] & 7) * 100 + p.attrs[ATTR.ERROR][3] : 0);

/** One connection (UDP / TCP / TLS) that can send a message and wait for its answer. */
async function open(transport, host, port) {
  if (transport === "udp") {
    const { address, family } = await dns.lookup(host);
    const sock = dgram.createSocket(family === 6 ? "udp6" : "udp4");
    let waiting = null;
    sock.on("message", (m) => waiting?.(m));
    return {
      send: (msg, txid) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error(`no answer from ${host}:${port} over UDP`)), STEP_TIMEOUT_MS);
          const retry = setTimeout(() => {
            try {
              sock.send(msg, port, address); // UDP can drop a packet: ask once more
            } catch {
              /* socket already closed */
            }
          }, 1000);
          waiting = (m) => {
            const p = parse(m);
            if (!p || !p.txid.equals(txid)) return;
            clearTimeout(timer);
            clearTimeout(retry);
            resolve(p);
          };
          sock.send(msg, port, address, (err) => err && reject(err));
        }),
      close: () => {
        try {
          sock.close();
        } catch {
          /* already closed */
        }
      },
    };
  }
  // TCP and TLS: the same messages, one after another on the same connection
  const sock = await new Promise((resolve, reject) => {
    const s =
      transport === "tls"
        ? tls.connect({ host, port, servername: host, timeout: STEP_TIMEOUT_MS }, () => resolve(s))
        : net.connect({ host, port, timeout: STEP_TIMEOUT_MS }, () => resolve(s));
    s.once("error", reject);
    s.once("timeout", () => reject(new Error(`no connection to ${host}:${port} over ${transport.toUpperCase()}`)));
  });
  sock.setTimeout(0);
  let pending = Buffer.alloc(0);
  let waiting = null;
  sock.on("data", (d) => {
    pending = Buffer.concat([pending, d]);
    while (pending.length >= 20) {
      const total = 20 + pending.readUInt16BE(2);
      if (pending.length < total) return;
      const p = parse(pending.subarray(0, total));
      pending = pending.subarray(total);
      if (p) waiting?.(p);
    }
  });
  return {
    send: (msg, txid) =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no answer from ${host}:${port} over ${transport.toUpperCase()}`)), STEP_TIMEOUT_MS);
        waiting = (p) => {
          if (!p.txid.equals(txid)) return;
          clearTimeout(timer);
          resolve(p);
        };
        sock.write(msg, (err) => err && reject(err));
      }),
    close: () => sock.destroy(),
  };
}

const wantUdpTransport = attr(ATTR.TRANSPORT, Buffer.from([17, 0, 0, 0])); // we ask for a UDP relay

async function tryOne({ transport, host, port }, username, credential) {
  const t0 = Date.now();
  const conn = await open(transport, host, port);
  try {
    // 1) without a login: the server tells us its realm and a nonce
    const first = buildMessage({ type: TYPE.ALLOCATE, attrs: [wantUdpTransport] });
    let r = await conn.send(first.msg, first.txid);
    if (r.type === TYPE.ALLOCATE_OK) return { ms: Date.now() - t0, note: "this server needs no login" };
    if (r.type !== TYPE.ALLOCATE_ERR || errorCode(r) !== 401) throw new Error(`unexpected answer (error ${errorCode(r) || r.type}) from ${host}:${port}`);
    let realm = r.attrs[ATTR.REALM];
    let nonce = r.attrs[ATTR.NONCE];
    if (!realm || !nonce) throw new Error(`${host}:${port} did not give a realm / nonce`);

    // 2) with the login
    const authed = (type, extra = []) => {
      const key = crypto.createHash("md5").update(Buffer.concat([Buffer.from(`${username}:`), realm, Buffer.from(`:${credential}`)])).digest();
      return buildMessage({ type, key, attrs: [...extra, attr(ATTR.USERNAME, Buffer.from(username)), attr(ATTR.REALM, realm), attr(ATTR.NONCE, nonce)] });
    };
    let a = authed(TYPE.ALLOCATE, [wantUdpTransport]);
    r = await conn.send(a.msg, a.txid);
    if (r.type === TYPE.ALLOCATE_ERR && errorCode(r) === 438 && r.attrs[ATTR.NONCE]) {
      nonce = r.attrs[ATTR.NONCE]; // the nonce went stale while we waited: once more with the new one
      realm = r.attrs[ATTR.REALM] || realm;
      a = authed(TYPE.ALLOCATE, [wantUdpTransport]);
      r = await conn.send(a.msg, a.txid);
    }
    if (r.type === TYPE.ALLOCATE_ERR) {
      const code = errorCode(r);
      if (code === 486) return { ms: Date.now() - t0, note: "login accepted (the server says its relay quota is full right now)" };
      throw new Error(code === 401 || code === 441 ? `${host}:${port} rejected the username / password` : `${host}:${port} refused (error ${code})`);
    }
    if (r.type !== TYPE.ALLOCATE_OK) throw new Error(`unexpected answer (${r.type}) from ${host}:${port}`);

    // 3) hand the relay address back at once (best effort)
    try {
      const bye = authed(TYPE.REFRESH, [attr(ATTR.LIFETIME, Buffer.from([0, 0, 0, 0]))]);
      await conn.send(bye.msg, bye.txid);
    } catch {
      /* it expires by itself after a few minutes */
    }
    return { ms: Date.now() - t0, note: "" };
  } finally {
    conn.close();
  }
}

/** The servers of one RTCIceServer, in the order we try them: UDP, TCP, TLS. */
function candidates(urls) {
  const out = [];
  for (const u of urls) {
    const m = /^(turns?):([^:?]+)(?::(\d+))?(?:\?transport=(udp|tcp))?$/i.exec(u);
    if (!m) continue;
    const secure = m[1].toLowerCase() === "turns";
    const transport = secure ? "tls" : (m[4] || "udp").toLowerCase();
    out.push({ transport, host: m[2], port: Number(m[3]) || (secure ? 5349 : 3478) });
  }
  const rank = { udp: 0, tcp: 1, tls: 2 };
  const seen = new Set();
  return out
    .sort((x, y) => rank[x.transport] - rank[y.transport])
    .filter((c) => !seen.has(c.transport + c.host + c.port) && seen.add(c.transport + c.host + c.port))
    .filter((c, _i, all) => all.filter((o) => o.transport === c.transport).indexOf(c) === 0); // one try per kind
}

/**
 * Check one RTCIceServer { urls, username, credential }.
 * Resolves { via, host, port, ms, note, failed: [..] } as soon as ONE route works (failed lists routes that did not),
 * rejects with a short sentence when none does.
 */
export async function probeAllocation(server) {
  const list = candidates(server.urls || []);
  if (!list.length) throw new Error("no turn: address to check");
  const failed = [];
  for (const c of list) {
    try {
      const r = await tryOne(c, server.username, server.credential);
      return { via: c.transport.toUpperCase(), host: c.host, port: c.port, ms: r.ms, note: r.note, failed };
    } catch (e) {
      failed.push(`${c.transport.toUpperCase()}: ${e.message}`);
    }
  }
  throw new Error(failed.join("; "));
}
