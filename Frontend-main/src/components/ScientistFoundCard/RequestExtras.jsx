import { useState, useEffect, useRef } from "react";
import { ChevronRight, Plus, X, MessageSquare, Pencil } from "lucide-react";

// The "Add test" row, the selected tests and the note for the scientist.
// Same look and behaviour as on the "looking for a scientist" screen — it
// reuses that screen's styles — so whatever was added or written there
// is still here.
import "../RequestStatusCard/RequestStatusCard.css";

const NOTE_MAX_LENGTH = 200;

function RequestExtras({
  canAddTest,
  onAddTest,
  note = "",
  onNoteChange,
  tests = [],
  onRemoveTest,
}) {
  const [editingNote, setEditingNote] = useState(false);
  const [draft, setDraft] = useState("");
  const draftRef = useRef(null);

  useEffect(() => {
    if (editingNote) {
      draftRef.current?.focus();
    }
  }, [editingNote]);

  const openNoteEditor = () => {
    setDraft(note);
    setEditingNote(true);
  };

  const cancelNote = () => {
    setEditingNote(false);
    setDraft("");
  };

  const saveNote = () => {
    onNoteChange?.(draft.trim());
    setEditingNote(false);
  };

  return (
    <div className="request-status-list">
      {canAddTest && (
        <div className="request-status-tests">
          <button type="button" className="request-status-row" onClick={onAddTest}>
            <span className="request-status-row-icon">
              <Plus size={16} />
            </span>
            <span className="request-status-row-text">Add test</span>
            <ChevronRight size={16} className="request-status-chevron" />
          </button>

          {tests.length > 0 && (
            <ul className="request-status-chips" aria-label="Tests on this request">
              {tests.map((test) => (
                <li key={test} className="request-status-chip">
                  <span className="request-status-chip-label">{test}</span>

                  {/* the last test can't be removed — a request needs at least one */}
                  {tests.length > 1 && (
                    <button
                      type="button"
                      className="request-status-chip-remove"
                      aria-label={`Remove ${test}`}
                      onClick={() => onRemoveTest?.(test)}
                    >
                      <X size={14} strokeWidth={2.6} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {editingNote ? (
        <div className="request-status-note-editor">
          <label className="request-status-note-title" htmlFor="found-request-note">
            Note for the scientist
          </label>

          <textarea
            id="found-request-note"
            ref={draftRef}
            className="request-status-notes-input"
            placeholder="e.g. Call me when you arrive at the gate"
            value={draft}
            maxLength={NOTE_MAX_LENGTH}
            onChange={(e) => setDraft(e.target.value)}
            rows={3}
          />

          <div className="request-status-note-footer">
            <span className="request-status-note-count">
              {draft.length}/{NOTE_MAX_LENGTH}
            </span>

            <div className="request-status-note-actions">
              <button
                type="button"
                className="request-status-note-btn request-status-note-btn-cancel"
                onClick={cancelNote}
              >
                Cancel
              </button>
              <button
                type="button"
                className="request-status-note-btn request-status-note-btn-save"
                onClick={saveNote}
              >
                Save
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button type="button" className="request-status-row" onClick={openNoteEditor}>
          <span className="request-status-row-icon">
            <MessageSquare size={16} />
          </span>

          <span
            className={
              note
                ? "request-status-row-text request-status-row-text-saved"
                : "request-status-row-text"
            }
          >
            {note || "Any notes for scientist?"}
          </span>

          {note ? (
            <Pencil size={15} className="request-status-chevron" aria-label="Edit note" />
          ) : (
            <ChevronRight size={16} className="request-status-chevron" />
          )}
        </button>
      )}
    </div>
  );
}

export default RequestExtras;
