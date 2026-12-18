import { useCallback, useEffect, useRef, useState } from "react";
import { shrinkImage } from "../utils/shrinkImage";
import { getSocket } from "../comms/socket";
import { useComms } from "../comms/commsContext";
import * as api from "../api/commsApi";

/*
 * In-app conversation with the matched scientist, connected to the real chat
 * (backend routes/conversations.js + socket events). The messages live here (not
 * inside the chat page) so closing the page with the X never ends or clears the
 * conversation, and new messages still count as unread while it is closed.
 *
 *   send(text)              POST /conversations/:jobId/messages
 *   sendFile(file)          POST /conversations/:jobId/attachments   (photo / PDF / Word, max 8 MB)
 *   sendVoice(blob, secs)   same, as a voice note
 *   retry(message)          sends a failed message again
 *   notifyTyping()          tells the scientist you are typing
 *   online                  is the scientist connected right now
 */

export const QUICK_REPLIES = [
  "It's urgent",
  "I need assistance",
  "Where are you now?",
  "I'm at the gate",
];

// What the user may attach. Same limit and types as the backend.
export const MAX_ATTACHMENT_MB = 8;
export const ATTACHMENT_ACCEPT = "image/*,application/pdf,.pdf,.doc,.docx";

export function checkAttachment(file) {
  const okType =
    file.type.startsWith("image/") ||
    file.type === "application/pdf" ||
    /\.(pdf|docx?|jpe?g|png|heic|heif|webp|gif)$/i.test(file.name);

  if (!okType) return "Only photos, PDFs and Word documents can be sent.";
  if (file.size > MAX_ATTACHMENT_MB * 1024 * 1024) {
    return `Files must be smaller than ${MAX_ATTACHMENT_MB} MB.`;
  }
  return null;
}

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// server message -> what ScientistChatPage draws
function toView(m, role) {
  const base = {
    id: m.id || m.clientId,
    clientId: m.clientId || null,
    from: m.senderRole === role ? "me" : "scientist", // "me" | "scientist"
    at: Date.parse(m.createdAt) || Date.now(),
    pending: Boolean(m.pending),
    failed: Boolean(m.failed),
    delivered: Boolean(m.deliveredAt || m.readAt), // second grey tick
    read: Boolean(m.readAt), // blue ticks: seen
  };
  const a = m.attachment;
  if (a && a.kind === "audio") {
    return { ...base, kind: "voice", text: "", voice: { url: m.__preview || api.attachmentUrl(a.url), seconds: a.durationSec || 0 } };
  }
  if (a) {
    return {
      ...base,
      kind: "file",
      text: "",
      file: { name: a.name, size: a.size, mime: a.mime, isImage: a.kind === "image", url: m.__preview || api.attachmentUrl(a.url) },
    };
  }
  return { ...base, kind: "text", text: m.text || "" };
}

export function useScientistChat({ active, viewing, jobId }) {
  const { setChatOpen } = useComms();
  const [messages, setMessages] = useState([]);
  const [typing, setTyping] = useState(false);
  const [unread, setUnread] = useState(0);
  const [online, setOnline] = useState(true);
  const [canSend, setCanSend] = useState(true);

  const roleRef = useRef("patient");
  const viewingRef = useRef(viewing);
  viewingRef.current = viewing;
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);
  const urlsRef = useRef([]); // local previews of files while they upload
  const previewsRef = useRef(new Map()); // clientId -> the local preview, kept on screen after the upload (no reload flash)
  const unsentRef = useRef(new Map()); // clientId -> { blob, opts } of files / voice notes, kept for "tap to retry"

  const live = Boolean(active && jobId);

  // add or replace a message (matched by id or by the id we made up when sending)
  const upsert = useCallback((m) => {
    setMessages((prev) => {
      const view = toView(m, roleRef.current);
      const i = prev.findIndex((x) => x.id === view.id || (view.clientId && x.clientId === view.clientId));
      if (i >= 0) {
        const copy = prev.slice();
        copy[i] = view;
        return copy;
      }
      return [...prev, view].sort((a, b) => a.at - b.at);
    });
  }, []);

  // load, then stay in sync while the booking is open
  useEffect(() => {
    if (!live) {
      urlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      urlsRef.current = [];
      setMessages([]);
      setUnread(0);
      setTyping(false);
      return undefined;
    }

    let stop = false;
    const socket = getSocket();
    const join = () => socket.emit("join", { jobId });

    (async () => {
      try {
        const c = await api.getConversation(jobId);
        if (stop) return;
        roleRef.current = c.role || "patient";
        setCanSend(c.active !== false);
        setOnline(c.otherOnline !== false);
        setUnread(viewingRef.current ? 0 : Number(c.unread) || 0);
        const r = await api.getMessages(jobId);
        if (stop) return;
        setMessages(r.messages.map((m) => toView(m, roleRef.current)));
        api.markDelivered(jobId).catch(() => {});
        if (viewingRef.current) api.markRead(jobId).catch(() => {});
      } catch {
        /* chat not open yet: the next message or poll fills it in */
      }
    })();

    const onNew = (m) => {
      if (String(m.jobId) !== String(jobId)) return;
      upsert(m);
      if (m.senderRole !== roleRef.current) {
        api.markDelivered(jobId).catch(() => {});
        setTyping(false);
        if (viewingRef.current) api.markRead(jobId).catch(() => {});
        else setUnread((n) => n + 1);
      }
    };
    // the other person's phone got my messages / opened the chat
    const onDelivered = (p) => {
      if (String(p?.jobId) !== String(jobId)) return;
      setMessages((prev) => prev.map((x) => (x.from === "me" ? { ...x, delivered: true } : x)));
    };
    const onRead = (p) => {
      if (p?.jobId && String(p.jobId) !== String(jobId)) return;
      setMessages((prev) => prev.map((x) => (x.from === "me" ? { ...x, delivered: true, read: true } : x)));
    };
    const onTyping = (p) => {
      if (String(p?.jobId) !== String(jobId)) return;
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 3000);
    };

    join();
    socket.on("connect", join);
    socket.on("message:new", onNew);
    socket.on("typing", onTyping);
    socket.on("message:delivered", onDelivered);
    socket.on("message:read", onRead);

    // Safety net: when the socket is down (common on phones), poll for new messages + presence.
    const poll = setInterval(async () => {
      try {
        if (!socket.connected) {
          const r = await api.getMessages(jobId);
          const fresh = r.messages.filter((x) => x.senderRole !== roleRef.current);
          setMessages((prev) => {
            const add = r.messages.filter((x) => !prev.some((p) => p.id === x.id || (x.clientId && p.clientId === x.clientId)));
            if (!add.length) return prev;
            if (!viewingRef.current) setUnread((n) => n + add.filter((x) => x.senderRole !== roleRef.current).length);
            return [...prev, ...add.map((x) => toView(x, roleRef.current))].sort((a, b) => a.at - b.at);
          });
          if (viewingRef.current && fresh.some((x) => !x.readAt)) api.markRead(jobId).catch(() => {});
        }
        // refresh "Delivered" / "Seen" on my messages even if a live event was missed
        if (viewingRef.current) {
          const r = await api.getMessages(jobId);
          setMessages((prev) =>
            prev.map((x) => {
              if (x.from !== "me") return x;
              const m = r.messages.find((y) => y.id === x.id || (y.clientId && y.clientId === x.clientId));
              return m ? { ...x, delivered: Boolean(m.deliveredAt || m.readAt), read: Boolean(m.readAt) } : x;
            })
          );
        }
        const c = await api.getConversation(jobId);
        setOnline(c.otherOnline !== false);
        setCanSend(c.active !== false);
      } catch {
        /* next tick */
      }
    }, 4000);

    return () => {
      stop = true;
      clearInterval(poll);
      clearTimeout(typingTimer.current);
      socket.off("connect", join);
      socket.off("message:new", onNew);
      socket.off("typing", onTyping);
      socket.off("message:delivered", onDelivered);
      socket.off("message:read", onRead);
    };
  }, [live, jobId, upsert]);

  // reading the conversation clears the unread number and marks the messages as read
  useEffect(() => {
    if (!live) return undefined;
    if (viewing) {
      setUnread(0);
      api.markRead(jobId).catch(() => {});
      setChatOpen(jobId); // no alert for messages that arrive while the chat is open
      return () => setChatOpen(null);
    }
    return undefined;
  }, [viewing, live, jobId, setChatOpen]);

  const deliver = useCallback(
    async (clientId, run) => {
      try {
        const r = await run();
        unsentRef.current.delete(clientId);
        upsert({ ...r.message, clientId, __preview: previewsRef.current.get(clientId) });
      } catch (e) {
        if (e?.message === "chat_closed") setCanSend(false);
        setMessages((prev) => prev.map((x) => (x.clientId === clientId ? { ...x, pending: false, failed: true } : x)));
      }
    },
    [upsert]
  );

  const sendText = useCallback(
    (text, clientId) => {
      setMessages((prev) => {
        const without = prev.filter((x) => x.clientId !== clientId);
        return [...without, { id: clientId, clientId, from: "me", kind: "text", text, at: Date.now(), pending: true }];
      });
      deliver(clientId, () => api.sendMessage(jobId, text, clientId));
    },
    [jobId, deliver]
  );

  const send = useCallback(
    (text) => {
      const clean = String(text || "").trim();
      if (!clean || !live || !canSend) return;
      sendText(clean, newId());
    },
    [live, canSend, sendText]
  );

  const sendBlob = useCallback(
    (blob, view, opts) => {
      if (!live || !canSend) return;
      const clientId = newId();
      const preview = URL.createObjectURL(blob);
      urlsRef.current.push(preview);
      setMessages((prev) => [...prev, { id: clientId, clientId, from: "me", at: Date.now(), pending: true, ...view(preview) }]);
      unsentRef.current.set(clientId, { blob, opts });
      previewsRef.current.set(clientId, preview);
      deliver(clientId, async () => {
        const out = await shrinkImage(blob); // photos are made smaller first: far quicker to upload
        return api.sendAttachment(jobId, out, { ...opts, name: out === blob ? opts.name : out.name, clientId });
      });
    },
    [jobId, live, canSend, deliver]
  );

  // a photo, PDF or Word file (medical results, ...)
  const sendFile = useCallback(
    (file) =>
      sendBlob(
        file,
        (url) => ({
          kind: "file",
          text: "",
          file: { name: file.name, size: file.size, mime: file.type, isImage: file.type.startsWith("image/"), url },
        }),
        { name: file.name }
      ),
    [sendBlob]
  );

  // a voice note recorded in the chat page
  const sendVoice = useCallback(
    (blob, seconds) =>
      sendBlob(blob, (url) => ({ kind: "voice", text: "", voice: { url, seconds } }), {
        name: "voice-message",
        durationSec: seconds,
      }),
    [sendBlob]
  );

  // tap "not sent" to try again
  const retry = useCallback(
    (message) => {
      if (!message?.clientId) return;
      setMessages((prev) => prev.map((x) => (x.clientId === message.clientId ? { ...x, failed: false, pending: true } : x)));
      if (message.kind === "text") {
        deliver(message.clientId, () => api.sendMessage(jobId, message.text, message.clientId));
      } else {
        const kept = unsentRef.current.get(message.clientId);
        if (kept) deliver(message.clientId, () => api.sendAttachment(jobId, kept.blob, { ...kept.opts, clientId: message.clientId }));
        else setMessages((prev) => prev.filter((x) => x.clientId !== message.clientId));
      }
    },
    [jobId, deliver]
  );

  const notifyTyping = useCallback(() => {
    if (!live || Date.now() - lastTypingSent.current < 2000) return;
    lastTypingSent.current = Date.now();
    getSocket().emit("typing", { jobId });
  }, [live, jobId]);

  return { messages, typing, unread, online, canSend, send, sendFile, sendVoice, retry, notifyTyping };
}
