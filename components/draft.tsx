"use client";
import { useEffect, useRef, useState } from "react";
import { Sparkles, PenLine } from "lucide-react";
import { sourceTitle } from "../public/source-title.mjs";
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
    [previewMessage, setPreviewMessage] = useState(""),
    [saving, setSaving] = useState(false);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  function close() {
    if (!saving) onClose();
  }
  function useNote() {
    pending.current?.abort();
    pending.current = null;
    setProgress("");
    setError("");
    setTitle(sourceTitle("", note.trim()).title);
    setDescription(note.trim());
    setPreviewMessage("Draft prepared directly from the source note.");
    setPreview(true);
  }
  async function generate() {
    const controller = new AbortController();
    pending.current = controller;
    const source = note.trim();
    setError("");
    setProgress("Preparing model…");
    const timer = setTimeout(
      () =>
        controller.abort(
          new Error("The model timed out. Retry or use the note directly."),
        ),
      180000,
    );
    let worker: Worker | undefined;
    try {
      let result: { title: string; description: string; usedExcerpt?: boolean };
      if (browserAI) {
        const w = new Worker("/extract-worker.js", { type: "module" });
        worker = w;
        result = await new Promise((resolve, reject) => {
          controller.signal.addEventListener(
            "abort",
            () => reject(controller.signal.reason),
            { once: true },
          );
          w.onerror = () =>
            reject(
              new Error(
                "The model could not load. Retry or use the note directly.",
              ),
            );
          w.onmessage = ({ data }) => {
            if (data.status) setProgress(data.status);
            else if (data.error) reject(new Error(data.error));
            else resolve({ ...data.draft, usedExcerpt: data.usedExcerpt });
          };
          w.postMessage(source);
        });
      } else {
        result = await api(
          "/api/extract",
          "POST",
          { note: source },
          controller.signal,
        );
      }
      if (controller.signal.aborted) return;
      const draft = draftSchema.parse({
        title: result.title,
        description: result.description,
      });
      setTitle(draft.title);
      setDescription(draft.description);
      setPreviewMessage(
        result.usedExcerpt
          ? "A source excerpt replaced the model’s suggested title. Review it before saving."
          : "Review the extracted draft before saving.",
      );
      setPreview(true);
    } catch (e) {
      if (
        pending.current === controller &&
        !(
          controller.signal.aborted &&
          controller.signal.reason?.name === "AbortError"
        )
      )
        setError((e as Error).message);
    } finally {
      clearTimeout(timer);
      worker?.terminate();
      if (pending.current === controller) {
        pending.current = null;
        setProgress("");
      }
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
              readOnly={!!progress}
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
          <div className="buttons">
            <button
              className="primary"
              disabled={!!progress || note.trim().length < 10}
              onClick={generate}
            >
              <Sparkles size={16} />
              {progress || "Prepare draft"}
            </button>
            <button
              className="secondary"
              disabled={note.trim().length < 10}
              onClick={useNote}
            >
              Use note directly
            </button>
          </div>
        </section>
      ) : (
        <form className="form" onSubmit={save}>
          {mode === "note" && (
            <>
              <p className="hint" role="status">
                {previewMessage}
              </p>
              <details className="source-preview">
                <summary>Compare with source note</summary>
                <p>{note}</p>
              </details>
            </>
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
