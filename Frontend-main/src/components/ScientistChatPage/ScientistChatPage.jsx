import { useEffect, useRef, useState } from "react";
import {
  X,
  Phone,
  SendHorizontal,
  Paperclip,
  Mic,
  Trash2,
  Play,
  Pause,
  FileText,
} from "lucide-react";
import ScientistAvatar from "../ScientistAvatar/ScientistAvatar";
import {
  QUICK_REPLIES,
  ATTACHMENT_ACCEPT,
  checkAttachment,
} from "../../hooks/UseScientistChat";
import { useVoiceRecorder, MAX_VOICE_SECONDS } from "../../hooks/UseVoiceRecorder";
import "./ScientistChatPage.css";

const formatTime = (ms) => {
  const d = new Date(ms);
  let h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, "0");
  const ampm = h >= 12 ? "pm" : "am";
  h = h % 12 || 12;
  return `${h}:${m}${ampm}`;
};

const mmss = (total) => {
  const t = Math.max(0, Math.round(total));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

const formatSize = (bytes) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

// A voice note you can play, with a progress bar.
const WAVE_BARS = 36;
const peaksCache = new Map();

// steady pseudo-random bars, used until (or if) the real waveform of the recording can be read
function fakePeaks(seed) {
  let h = 0;
  for (const ch of String(seed)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return Array.from({ length: WAVE_BARS }, (_, i) => {
    h = (h * 1664525 + 1013904223) >>> 0;
    return 0.25 + 0.75 * Math.abs(Math.sin(i * 0.6) * 0.5 + ((h % 1000) / 1000) * 0.5);
  });
}

// the real loudness of the recording, one value per bar
async function realPeaks(url) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  const ctx = new Ctx();
  try {
    const buf = await (await fetch(url)).arrayBuffer();
    const audio = await new Promise((resolve, reject) => ctx.decodeAudioData(buf, resolve, reject));
    const data = audio.getChannelData(0);
    const block = Math.max(1, Math.floor(data.length / WAVE_BARS));
    const peaks = [];
    for (let i = 0; i < WAVE_BARS; i += 1) {
      let sum = 0;
      for (let j = 0; j < block; j += 1) sum += Math.abs(data[i * block + j] || 0);
      peaks.push(sum / block);
    }
    const max = Math.max(...peaks, 0.001);
    return peaks.map((p) => 0.18 + 0.82 * (p / max));
  } catch {
    return null;
  } finally {
    ctx.close?.();
  }
}

function VoiceNote({ voice }) {
  const audioRef = useRef(null);
  const barsRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [peaks, setPeaks] = useState(() => peaksCache.get(voice.url) || fakePeaks(voice.url));
  const [total, setTotal] = useState(voice.seconds || 0);

  useEffect(() => {
    if (peaksCache.has(voice.url)) return undefined;
    let off = false;
    realPeaks(voice.url).then((p) => {
      if (!p || off) return;
      peaksCache.set(voice.url, p);
      setPeaks(p);
    });
    return () => {
      off = true;
    };
  }, [voice.url]);

  const progress = total > 0 ? Math.min(1, time / total) : 0;

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) audio.play().catch(() => {});
    else audio.pause();
  };

  // tap or drag on the bars to jump to that point
  const seekTo = (e) => {
    const audio = audioRef.current;
    const box = barsRef.current?.getBoundingClientRect();
    if (!audio || !box || !total) return;
    audio.currentTime = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * total;
    setTime(audio.currentTime);
  };
  const dragging = useRef(false);

  // the dot glides: while playing, read the position every screen frame (timeupdate only fires a few times a second)
  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    const loop = () => {
      if (!dragging.current && audioRef.current) setTime(audioRef.current.currentTime);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  return (
    <div className="vn">
      <button
        type="button"
        className="vn-play"
        onClick={toggle}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
      >
        {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
      </button>

      <div className="vn-body">
        <div
          className="vn-bars"
          ref={barsRef}
          onPointerDown={(e) => {
            dragging.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            seekTo(e);
          }}
          onPointerMove={(e) => dragging.current && seekTo(e)}
          onPointerUp={() => {
            dragging.current = false;
          }}
          onPointerCancel={() => {
            dragging.current = false;
          }}
          role="slider" aria-label="Voice message position" aria-valuenow={Math.round(progress * 100)}>
          {peaks.map((p, i) => (
            <span
              key={i}
              className={(i + 0.5) / WAVE_BARS <= progress ? "vn-bar vn-bar-on" : "vn-bar"}
              style={{ height: `${Math.round(p * 100)}%` }}
            />
          ))}
          <i className="vn-dot" style={{ left: `calc(7px + (100% - 14px) * ${progress})` }} />
        </div>
        <span className="vn-dur">{mmss(playing || time > 0 ? Math.max(0, Math.round(total - time)) : Math.round(total))}</span>
      </div>

      <audio
        ref={audioRef}
        src={voice.url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setTotal(d);
        }}
        onEnded={() => {
          setPlaying(false);
          setTime(0);
        }}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
      />
    </div>
  );
}

function FileBubble({ file }) {
  if (file.isImage) {
    return (
      <a className="chat-image" href={file.url} target="_blank" rel="noreferrer">
        <img src={file.url} alt={file.name} />
      </a>
    );
  }

  return (
    <a className="chat-file" href={file.url} target="_blank" rel="noreferrer" download={file.name}>
      <span className="chat-file-icon">
        <FileText size={20} />
      </span>
      <span className="chat-file-text">
        <strong>{file.name}</strong>
        <small>{formatSize(file.size)}</small>
      </span>
    </a>
  );
}

/*
 * Full-screen in-app chat with the scientist.
 *
 * The X only closes this page. The conversation itself lives in
 * useScientistChat (owned by the parent), so nothing is lost or ended.
 * The phone button opens the call page (`onCall`).
 */
function ScientistChatPage({
  scientist,
  messages,
  typing,
  online = true,
  canSend = true,
  onTyping,
  onRetry,
  onSend,
  onSendFile,
  onSendVoice,
  onCall,
  callActive,
  onClose,
}) {
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState([]); // files chosen but not sent yet
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef(null);

  const voice = useVoiceRecorder({
    onAutoStop: ({ blob, seconds }) => onSendVoice?.(blob, seconds),
  });

  const showNotice = (text) => {
    setNotice(text);
    setTimeout(() => setNotice(""), 3500);
  };

  const handleFiles = (e) => {
    const picked = Array.from(e.target.files || []);
    e.target.value = ""; // lets the same file be chosen again
    const accepted = [];

    picked.forEach((file) => {
      const problem = checkAttachment(file);
      if (problem) showNotice(problem);
      else accepted.push(file);
    });

    if (accepted.length) setPending((prev) => [...prev, ...accepted].slice(0, 5));
  };

  const lastMineId = [...messages].reverse().find((m) => m.from === "me" && !m.pending && !m.failed)?.id;

  const startVoice = () => voice.start();


  const sendVoice = async () => {
    const result = await voice.stop();
    if (result) onSendVoice?.(result.blob, result.seconds);
  };
  const listRef = useRef(null);
  const inputRef = useRef(null);

  // keep the newest message in view
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, typing]);

  const submit = (text) => {
    const value = (text ?? draft).trim();
    if (!value && pending.length === 0) return;

    // files go first, then the message text
    pending.forEach((file) => onSendFile?.(file));
    setPending([]);

    if (value) onSend?.(value);
    setDraft("");
  };

  const name = scientist?.name ? `Sct. ${scientist.name}` : "Your scientist";

  return (
    <div className="chat-page" role="dialog" aria-label={`Chat with ${name}`}>
      <div className="chat-shell">
        <header className="chat-header">
          <div className="chat-avatar">
            <ScientistAvatar photoUrl={scientist?.photoUrl} className="chat-avatar-img" />
            {online && <span className="chat-online" aria-hidden="true" />}
          </div>

          <div className="chat-header-text">
            <h1 className="chat-name">{name}</h1>
            <p className="chat-status">{typing ? "typing…" : online ? "Online" : "Offline"}</p>
          </div>

          <button
            type="button"
            className={callActive ? "chat-icon-btn chat-call chat-call-live" : "chat-icon-btn chat-call"}
            onClick={onCall}
            aria-label={callActive ? "Return to call" : "Call scientist"}
          >
            <Phone size={19} strokeWidth={2.2} />
          </button>

          <button type="button" className="chat-icon-btn chat-close" onClick={onClose} aria-label="Close chat">
            <X size={20} strokeWidth={2.4} />
          </button>
        </header>

        <div className="chat-list" ref={listRef}>
          <p className="chat-safe-note">
            Chat about your booking with your scientist. Messages stay here even if you close this page.
          </p>

          {messages.map((msg, i) => {
            const prev = messages[i - 1];
            const grouped = prev && prev.from === msg.from;
            return (
              <div
                key={msg.clientId || msg.id}
                className={`chat-row chat-row-${msg.from}${grouped ? " chat-row-grouped" : ""}`}
              >
                {msg.kind === "voice" ? (
                  <div className="chat-bubble chat-bubble-media">
                    <VoiceNote voice={msg.voice} />
                  </div>
                ) : msg.kind === "file" ? (
                  <div className="chat-bubble chat-bubble-media">
                    <FileBubble file={msg.file} />
                  </div>
                ) : (
                  <div className="chat-bubble">{msg.text}</div>
                )}
                {msg.failed ? (
                  <button type="button" className="chat-time" style={{ color: "#c62828", background: "none", border: 0, padding: 0 }} onClick={() => onRetry?.(msg)}>
                    Not sent · tap to retry
                  </button>
                ) : (
                  msg.pending ? (
                  <span className="chat-time">Sending…</span>
                ) : (
                  <>
                    <span className="chat-time">{formatTime(msg.at)}</span>
                    {msg.from === "me" && msg.id === lastMineId && (
                      <span className={msg.read ? "chat-receipt chat-receipt-seen" : "chat-receipt"}>
                        {msg.read ? "Seen" : msg.delivered ? "Delivered" : "Sent"}
                      </span>
                    )}
                  </>
                )
                )}
              </div>
            );
          })}

          {typing && (
            <div className="chat-row chat-row-scientist">
              <div className="chat-bubble chat-typing" aria-label="typing">
                <span /><span /><span />
              </div>
            </div>
          )}
        </div>

        <div className="chat-quick" role="group" aria-label="Quick replies">
          {QUICK_REPLIES.map((text) => (
            <button key={text} type="button" className="chat-chip" onClick={() => submit(text)}>
              {text}
            </button>
          ))}
        </div>

        {(notice || voice.error) && (
          <p className="chat-notice" role="alert">
            {notice || voice.error}
          </p>
        )}

        {pending.length > 0 && (
          <ul className="chat-pending" aria-label="Files ready to send">
            {pending.map((file, i) => (
              <li key={`${file.name}-${i}`} className="chat-pending-item">
                <FileText size={16} />
                <span>{file.name}</span>
                <button
                  type="button"
                  onClick={() => setPending((prev) => prev.filter((_, idx) => idx !== i))}
                  aria-label={`Remove ${file.name}`}
                >
                  <X size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}

        {voice.recording ? (
          <div className="chat-composer chat-recording">
            <button
              type="button"
              className="chat-rec-cancel"
              onClick={voice.cancel}
              aria-label="Delete recording"
            >
              <Trash2 size={20} />
            </button>

            <div className="chat-rec-live" aria-live="polite">
              <span className="chat-rec-dot" />
              <span className="chat-rec-time">{mmss(voice.seconds)}</span>
              <span className="chat-rec-wave" aria-hidden="true">
                <i /><i /><i /><i /><i /><i /><i />
              </span>
              <span className="chat-rec-max">/ {mmss(MAX_VOICE_SECONDS)}</span>
            </div>

            <button
              type="button"
              className="chat-send"
              onClick={sendVoice}
              aria-label="Send voice note"
            >
              <SendHorizontal size={20} strokeWidth={2.2} />
            </button>
          </div>
        ) : (
          <form
            className="chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
              inputRef.current?.focus();
            }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept={ATTACHMENT_ACCEPT}
              multiple
              hidden
              onChange={handleFiles}
            />

            <button
              type="button"
              className="chat-attach"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach a file or medical result"
            >
              <Paperclip size={20} />
            </button>

            <input
              ref={inputRef}
              className="chat-input"
              type="text"
              placeholder={canSend ? "Message" : "This chat is closed"}
              value={draft}
              maxLength={500}
              onChange={(e) => {
                setDraft(e.target.value);
                onTyping?.();
              }}
              disabled={!canSend}
              aria-label="Message"
            />

            {draft.trim() || pending.length > 0 ? (
              <button type="submit" className="chat-send" aria-label="Send message">
                <SendHorizontal size={20} strokeWidth={2.2} />
              </button>
            ) : (
              <button
                type="button"
                className="chat-send"
                onClick={startVoice}
                aria-label="Record a voice note"
              >
                <Mic size={20} strokeWidth={2.2} />
              </button>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

export default ScientistChatPage;
