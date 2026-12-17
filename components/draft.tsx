"use client";
import { useEffect, useRef, useState } from "react";
import { Sparkles, PenLine } from "lucide-react";
import Dialog from "./dialog";
import { api } from "./api";
import { draftSchema, type Ticket } from "@/lib/workflow";
export default function Draft({
  onClose,
  onSave,
  browserAI,
}: {
  onClose: () => void;
  onSave: (t: Ticket) => void;
  browserAI: boolean;
}) {
  const [mode, setMode] = useState<"manual" | "note">("manual"),
    [note, setNote] = useState(""),
    [title, setTitle] = useState(""),
    [description, setDescription] = useState(""),
    [progress, setProgress] = useState(""),
    [error, setError] = useState(""),
    [preview, setPreview] = useState(false),
    [usedExcerpt, setUsedExcerpt] = useState(false),
    [saving, setSaving] = useState(false);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  function close() {
    if (!saving) onClose();
  }
  async function generate() {
    setError("");
    setProgress("Preparing model…");
    try {
      let draft;
      if (browserAI) {
        const w = new Worker("/extract-worker.js", { type: "module" });
        worker.current = w;
        const result = await new Promise<{
          title: string;
          description: string;
        }>((resolve, reject) => {
          const timer = setTimeout(() => {
            w.terminate();
            reject(
              Error(
                "Model download timed out. Retry on a faster connection or use manual entry.",
              ),
            );
          }, 180000);
          w.onerror = () => {
            clearTimeout(timer);
            reject(
              Error(
                "The browser could not load the model. Retry or use manual entry.",
              ),
            );
          };
          w.onmessage = (e) => {
            if (e.data.status) {
              setProgress(e.data.status);
              return;
            }
            clearTimeout(timer);
            if (e.data.error) reject(Error(e.data.error));
            else {
              setUsedExcerpt(Boolean(e.data.usedExcerpt));
              resolve(e.data.draft);
            }
          };
          w.postMessage(note.trim());
        });
        draft = draftSchema.parse(result);
      } else {
        draft = await api<{ title: string; description: string }>(
          "/api/extract",
          "POST",
          { note },
        );
      }
      setTitle(draft.title);
      setDescription(draft.description);
      setPreview(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      worker.current?.terminate();
      worker.current = null;
      setProgress("");
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      onSave(
        await api<Ticket>("/api/requests", "POST", { title, description }),
      );
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }
  return (
    <Dialog title="New request" onClose={close}>
      <div className="mode">
        <button
          aria-pressed={mode === "manual"}
          onClick={() => {
            setMode("manual");
            setError("");
          }}
          disabled={!!progress || saving}
        >
          <PenLine size={15} />
          Manual entry
        </button>
        <button
          aria-pressed={mode === "note"}
          onClick={() => {
            setMode("note");
            setError("");
          }}
          disabled={!!progress || saving}
        >
          <Sparkles size={15} />
          From a note
        </button>
      </div>
      {mode === "note" && !preview ? (
        <section className="form">
          <label>
            Source note
            <textarea
              rows={5}
              maxLength={2000}
              placeholder="What needs to happen, and why?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <p className="muted">
            {browserAI
              ? "Your browser downloads a language model on first use. The note stays on this device until you save a draft."
              : "A language model will prepare an editable title and description."}
          </p>
          <button
            className="primary"
            disabled={!!progress || note.trim().length < 10}
            onClick={generate}
          >
            <Sparkles size={16} />
            {progress || "Prepare draft"}
          </button>
        </section>
      ) : (
        <form className="form" onSubmit={save}>
          {mode === "note" && (
            <p className="hint">
              <Sparkles size={16} />{" "}
              {usedExcerpt
                ? "The model summary did not match the note. Review this source excerpt before saving."
                : "Review the extracted draft before saving."}
            </p>
          )}
          <label>
            Title
            <input
              required
              maxLength={100}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What are you requesting?"
            />
          </label>
          <label>
            Description
            <textarea
              required
              rows={5}
              maxLength={2000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include the context a reviewer will need."
            />
          </label>
          <div className="buttons">
            {mode === "note" && (
              <button
                type="button"
                className="secondary"
                onClick={() => setPreview(false)}
              >
                Edit note
              </button>
            )}
            <button
              className="primary"
              disabled={saving || !title.trim() || !description.trim()}
            >
              {saving ? "Saving…" : "Create draft"}
            </button>
          </div>
        </form>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
