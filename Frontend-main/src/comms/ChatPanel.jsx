import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Send, Paperclip, FileText } from "lucide-react";
import { shrinkImage } from "../utils/shrinkImage";
import { getSocket } from "./socket";
import { useComms } from "./commsContext";
import * as api from "../api/commsApi";
import "./comms.css";

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** In-app chat between the patient and the matched scientist for one job. */
export default function ChatPanel({ jobId, onClose }) {
  const { setChatOpen } = useComms();
  const [info, setInfo] = useState(null); // { role, otherName, active }
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef(null);
  const roleRef = useRef(null);
  const lastTyping = useRef(0);
  const typingTimer = useRef(null);

  useEffect(() => {
    setChatOpen(jobId);
    let stop = false;
    const s = getSocket();
    const join = () => s.emit("join", { jobId });

    (async () => {
      try {
        const c = await api.getConversation(jobId);
        if (stop) return;
        roleRef.current = c.role;
        setInfo(c);
        const m = await api.getMessages(jobId);
        if (!stop) setMsgs(m.messages);
        api.markRead(jobId).catch(() => {});
      } catch {
        if (!stop) setError("Chat isn't available right now");
      }
    })();

    const onNew = (m) => {
      if (m.jobId !== jobId) return;
      setMsgs((prev) => {
        const i = prev.findIndex((x) => x.id === m.id || (m.clientId && x.clientId === m.clientId));
        if (i >= 0) {
          const copy = prev.slice();
          copy[i] = m;
          return copy;
        }
        return [...prev, m];
      });
      if (m.senderRole !== roleRef.current) { api.markDelivered(jobId).catch(() => {}); api.markRead(jobId).catch(() => {}); }
    };
    const onRead = (p) => {
      if (p.jobId === jobId) setMsgs((prev) => prev.map((x) => (x.senderRole === roleRef.current && !x.readAt ? { ...x, readAt: p.at } : x)));
    };
    const onDelivered = (p) => {
      if (p.jobId === jobId) setMsgs((prev) => prev.map((x) => (x.senderRole === roleRef.current && !x.deliveredAt ? { ...x, deliveredAt: p.at } : x)));
    };
    const onTyping = (p) => {
      if (p.jobId !== jobId) return;
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 3000);
    };

    join();
    s.on("connect", join);
    s.on("message:new", onNew);
    s.on("message:read", onRead);
    s.on("message:delivered", onDelivered);
    s.on("typing", onTyping);
    return () => {
      stop = true;
      setChatOpen(null);
      s.off("connect", join);
      s.off("message:new", onNew);
      s.off("message:read", onRead);
      s.off("message:delivered", onDelivered);
      s.off("typing", onTyping);
      clearTimeout(typingTimer.current);
    };
  }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fallback: if the socket is down (common on phones with a dev certificate), poll for new messages.
  useEffect(() => {
    const t = setInterval(async () => {
      if (getSocket().connected) return;
      try {
        const r = await api.getMessages(jobId);
        if (r.messages.some((x) => x.senderRole !== roleRef.current && !x.readAt)) api.markRead(jobId).catch(() => {});
        setMsgs((prev) => {
          const fresh = r.messages.filter((x) => !prev.some((p) => p.id === x.id || (x.clientId && p.clientId === x.clientId)));
          if (!fresh.length) return prev;
          return [...prev, ...fresh].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        });
      } catch {
        /* next tick */
      }
    }, 3000);
    return () => clearInterval(t);
  }, [jobId]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [msgs.length, typing]);

  const deliver = async (clientId, body) => {
    try {
      const r = await api.sendMessage(jobId, body, clientId);
      setMsgs((prev) => prev.map((x) => (x.clientId === clientId ? r.message : x)));
    } catch (e) {
      setMsgs((prev) => prev.map((x) => (x.clientId === clientId ? { ...x, failed: true, pending: false } : x)));
      setError(e?.message === "chat_closed" ? "This chat is closed" : "");
    }
  };

  const send = () => {
    const body = text.trim();
    if (!body || !info?.active) return;
    const clientId = newId();
    setText("");
    setMsgs((prev) => [
      ...prev,
      { id: clientId, clientId, jobId, senderRole: info.role, text: body, createdAt: new Date().toISOString(), pending: true },
    ]);
    deliver(clientId, body);
  };

  const sendFile = async (file) => {
    if (file.size > 8 * 1024 * 1024) return setError("Files must be smaller than 8 MB.");
    const clientId = newId();
    const preview = URL.createObjectURL(file); // shown at once, and kept on screen afterwards (no blink when the real link loads)
    setError("");
    setMsgs((prev) => [
      ...prev,
      {
        id: clientId, clientId, jobId, senderRole: info.role, text: "", createdAt: new Date().toISOString(), pending: true,
        attachment: { kind: file.type.startsWith("image/") ? "image" : "file", url: preview, name: file.name },
      },
    ]);
    try {
      const out = await shrinkImage(file); // photos are made smaller first: far quicker to upload
      const r = await api.sendAttachment(jobId, out, { name: out.name, clientId });
      setMsgs((prev) => prev.map((x) => (x.clientId === clientId ? { ...r.message, attachment: { ...r.message.attachment, url: preview } } : x)));
    } catch (e) {
      URL.revokeObjectURL(preview);
      setMsgs((prev) => prev.filter((x) => x.clientId !== clientId));
      setError(e?.message === "file_type_not_allowed" ? "Only photos, PDFs and Word files can be sent." : "Could not send the file. Try again.");
    }
  };

  const retry = (m) => {
    setMsgs((prev) => prev.map((x) => (x.clientId === m.clientId ? { ...x, failed: false, pending: true } : x)));
    deliver(m.clientId, m.text);
  };

  const onType = (v) => {
    setText(v);
    if (Date.now() - lastTyping.current > 2000) {
      lastTyping.current = Date.now();
      getSocket().emit("typing", { jobId });
    }
  };

  const lastMineIdx = msgs.map((m) => m.senderRole === info?.role).lastIndexOf(true);

  return (
    <div className="lc-chat" role="dialog" aria-label="Chat">
      <header className="lc-chat-head">
        <button type="button" onClick={onClose} aria-label="Back" className="lc-chat-back">
          <ArrowLeft size={22} />
        </button>
        <div>
          <strong>{info?.otherName || "Chat"}</strong>
          <small>{typing ? "typing…" : info ? `You are the ${info.role}` : "LABLY in-app message"}</small>
        </div>
      </header>

      <div className="lc-chat-list" ref={listRef}>
        {msgs.length === 0 && !error && <p className="lc-chat-empty">Say hello. Messages stay inside LABLY.</p>}
        {msgs.map((m, i) => {
          const mine = m.senderRole === info?.role;
          const roleWord = m.senderRole === "scientist" ? "Scientist" : "Patient";
          const who = mine ? `You (${roleWord})` : m.senderRole === "scientist" ? `Scientist · ${info?.otherName || ""}` : "Patient";
          return (
            <div key={m.clientId || m.id} className={`lc-msg ${mine ? "lc-mine" : "lc-theirs"} lc-role-${m.senderRole}`}>
              <small className="lc-who">{who}</small>
              <div className="lc-bubble" onClick={m.failed ? () => retry(m) : undefined}>
                {m.attachment?.kind === "image" && (
                  <a href={api.attachmentUrl(m.attachment.url)} target="_blank" rel="noreferrer">
                    <img src={api.attachmentUrl(m.attachment.url)} alt={m.attachment.name || "photo"} style={{ display: "block", maxWidth: "100%", maxHeight: 260, borderRadius: 10 }} />
                  </a>
                )}
                {m.attachment?.kind === "audio" && (
                  <audio controls preload="metadata" src={api.attachmentUrl(m.attachment.url)} style={{ display: "block", maxWidth: "100%" }} />
                )}
                {m.attachment?.kind === "file" && (
                  <a href={api.attachmentUrl(m.attachment.url)} target="_blank" rel="noreferrer" style={{ display: "flex", alignItems: "center", gap: 8, color: "inherit" }}>
                    <FileText size={20} /> <span>{m.attachment.name || "File"}</span>
                  </a>
                )}
                {m.text}
              </div>
              <small className="lc-meta">
                {new Date(m.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                {m.pending && " · sending…"}
                {m.failed && " · not sent, tap to retry"}
                {mine && i === lastMineIdx && (m.readAt ? " · Seen" : m.deliveredAt ? " · Delivered" : "")}
              </small>
            </div>
          );
        })}
      </div>

      {error && <p className="lc-chat-error">{error}</p>}
      {info && !info.active && <p className="lc-chat-error">This chat is closed because the request has ended.</p>}

      <div className="lc-chat-input">
        <label style={{ display: "flex", alignItems: "center", padding: "0 6px", cursor: info?.active ? "pointer" : "default", opacity: info?.active ? 1 : 0.4 }} aria-label="Attach a photo or file">
          <Paperclip size={20} />
          <input type="file" accept="image/*,application/pdf,.pdf,.doc,.docx" hidden disabled={!info?.active}
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) sendFile(f); }} />
        </label>
        <input
          value={text}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Type a message"
          maxLength={2000}
          disabled={!info?.active}
        />
        <button type="button" onClick={send} disabled={!text.trim() || !info?.active} aria-label="Send">
          <Send size={20} />
        </button>
      </div>
    </div>
  );
}
