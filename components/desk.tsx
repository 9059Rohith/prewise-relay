"use client";
import { useEffect, useRef, useState } from "react";
import {
  GitPullRequest,
  Plus,
  ChevronDown,
  ClipboardList,
  FilePenLine,
  Inbox,
  CircleCheck,
  ArrowUpRight,
  Check,
  Clock3,
  UserRound,
} from "lucide-react";
import {
  actionLabels,
  available,
  stateLabels,
  type Actor,
  type Role,
  type Action,
  type Ticket,
  type Status,
} from "@/lib/workflow";
import { api } from "./api";
import Dialog from "./dialog";
import Draft from "./draft";
const filters = ["All requests", "Drafts", "In review", "Resolved"] as const;
type Filter = (typeof filters)[number];
const group = (s: Status): Filter =>
  s === "Draft" ? "Drafts" : s === "Submitted" ? "In review" : "Resolved";
function Badge({ status }: { status: Status }) {
  return (
    <span className={"badge " + status}>
      <i />
      {stateLabels[status]}
    </span>
  );
}
const date = (s: string) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(
    new Date(s),
  );
const time = (s: string) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(s));
const titles: Record<Status, string> = {
  Draft: "Draft created",
  Submitted: "Submitted for review",
  Approved: "Request approved",
  Rejected: "Request rejected",
  Cancelled: "Request cancelled",
};
export default function Desk({ browserAI }: { browserAI: boolean }) {
  const [actor, setActor] = useState<Actor | null>(null),
    [items, setItems] = useState<Ticket[]>([]),
    [selected, setSelected] = useState(""),
    [filter, setFilter] = useState<Filter>("All requests"),
    [busy, setBusy] = useState(true),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [draft, setDraft] = useState(false),
    [reason, setReason] = useState(""),
    [confirm, setConfirm] = useState<Action | null>(null);
  const panel = useRef<HTMLElement | null>(null),
    started = useRef(false);
  async function enter(role?: Role) {
    setBusy(true);
    setError("");
    try {
      const who = await api<Actor>(
        "/api/session",
        "POST",
        role ? { role } : {},
      );
      setActor(who);
      setItems([]);
      const rows = await api<Ticket[]>("/api/requests");
      setItems(rows);
      setSelected((s) =>
        rows.some((r) => r.id === s) ? s : rows[0]?.id || "",
      );
      setFilter("All requests");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!started.current) {
      started.current = true;
      void enter();
    }
  }, []);
  const visible = items.filter(
      (t) => filter === "All requests" || group(t.status) === filter,
    ),
    item = visible.find((t) => t.id === selected) || visible[0];
  function save(t: Ticket) {
    setItems((old) => [t, ...old.filter((v) => v.id !== t.id)]);
    setSelected(t.id);
    setFilter("All requests");
  }
  async function act(action: Action, decisionReason?: string) {
    if (!item) return;
    setBusy(true);
    setConfirm(null);
    setError("");
    setNotice("");
    try {
      const t = await api<Ticket>("/api/requests/" + item.id, "PATCH", {
        action,
        version: item.version,
        reason: decisionReason?.trim() || undefined,
      });
      save(t);
      setNotice(titles[t.status] + ".");
    } catch (e) {
      setError((e as Error).message);
      try {
        setItems(await api<Ticket[]>("/api/requests"));
      } catch {}
    } finally {
      setBusy(false);
    }
  }
  function select(id: string) {
    setSelected(id);
    if (window.matchMedia("(max-width: 800px)").matches)
      panel.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  return (
    <>
      <div className="topbar">
        <div className="frame nav">
          <div className="wordmark">
            <GitPullRequest size={28} strokeWidth={2.6} />
            Relay
          </div>
          <div className="role">
            <UserRound size={16} />
            <select
              aria-label="Workspace role"
              disabled={busy}
              value={actor?.role || "Creator"}
              onChange={(e) => {
                setNotice("");
                void enter(e.target.value as Role);
              }}
            >
              <option value="Creator">Creator view</option>
              <option value="Reviewer">Reviewer view</option>
            </select>
            <ChevronDown size={14} />
          </div>
        </div>
      </div>
      <main className="frame">
        <header className="hero">
          <div>
            <h1>
              Request desk<span>.</span>
            </h1>
            <p>
              {actor?.role === "Reviewer"
                ? "Review submitted requests and record a decision."
                : "Create requests and track each decision."}
            </p>
          </div>
          {actor?.role !== "Reviewer" && (
            <button
              className="primary"
              disabled={busy || !actor}
              onClick={() => {
                setDraft(true);
                setNotice("");
              }}
            >
              <Plus size={17} />
              New request
            </button>
          )}
        </header>
        <div className="stats">
          {(["Drafts", "In review", "Resolved"] as const).map((s, i) => {
            const Icon = [FilePenLine, Inbox, CircleCheck][i];
            return (
              <button
                key={s}
                className={"stat s" + i}
                aria-label={"Filter " + s}
                onClick={() => setFilter(s)}
              >
                <span className="stat-name">
                  <i />
                  {s}
                </span>
                <span className="stat-value">
                  {busy && !items.length
                    ? "–"
                    : items.filter((t) => group(t.status) === s).length}
                </span>
                <Icon className="stat-icon" size={26} strokeWidth={1.4} />
              </button>
            );
          })}
        </div>
        {error && (
          <div role="alert" className="error">
            {error}{" "}
            <button onClick={() => enter(actor?.role)}>Reload workspace</button>
          </div>
        )}
        <div
          role="status"
          aria-live="polite"
          className={notice ? "notice" : "sr"}
        >
          {notice}
        </div>
        <div className="columns">
          <section className="pane queue">
            <div className="pane-heading">
              <ClipboardList size={19} />
              <h2>Request queue</h2>
              <span className="count">{items.length}</span>
            </div>
            <div className="tabs" aria-label="Filter requests">
              {filters.map((f) => (
                <button
                  aria-pressed={f === filter}
                  key={f}
                  onClick={() => setFilter(f)}
                >
                  {f}
                </button>
              ))}
            </div>
            <div className="tablehead">
              <span>Request</span>
              <span>Status</span>
              <span>Updated</span>
            </div>
            {visible.map((t) => (
              <button
                key={t.id}
                className={"row " + (item?.id === t.id ? "chosen" : "")}
                onClick={() => select(t.id)}
                aria-pressed={item?.id === t.id}
              >
                <span className="row-title">
                  {t.title}
                  <small>REQ · {t.id.slice(0, 6).toUpperCase()}</small>
                </span>
                <Badge status={t.status} />
                <span className="updated">{date(t.updated)}</span>
              </button>
            ))}
            {!visible.length && (
              <p className="blank">
                {busy ? "Opening workspace…" : "No requests in this view."}
              </p>
            )}
          </section>
          <section ref={panel} className="pane detail">
            <div className="pane-heading">
              <ArrowUpRight size={20} />
              <h2>Request detail</h2>
            </div>
            {item && actor ? (
              <div className="detail-body">
                <div className="detail-meta">
                  <span>REQ · {item.id.slice(0, 6).toUpperCase()}</span>
                  <Badge status={item.status} />
                </div>
                <h3>{item.title}</h3>
                <h4>Description</h4>
                <p className="description">{item.description}</p>
                <div className="timeline">
                  <h4>
                    <Clock3 size={15} />
                    Activity
                  </h4>
                  <ol>
                    {item.history.map((e, i) => (
                      <li key={i}>
                        <span className={"step " + e.status}>
                          <Check size={10} strokeWidth={3} />
                        </span>
                        <div>
                          <strong>{titles[e.status]}</strong>
                          <small>
                            {e.actor} · {time(e.at)}
                          </small>
                          {e.reason && (
                            <p className="decision-reason">{e.reason}</p>
                          )}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
                {available(actor, item).length > 0 && (
                  <div className="buttons actions">
                    {available(actor, item).map((a) => (
                      <button
                        key={a}
                        disabled={busy}
                        className={
                          a === "submit" || a === "approve"
                            ? "primary"
                            : "secondary"
                        }
                        onClick={() => {
                          if (a === "reject" || a === "cancel") {
                            setReason("");
                            setConfirm(a);
                          } else void act(a);
                        }}
                      >
                        {actionLabels[a]}
                        {a === "submit" && <ArrowUpRight size={15} />}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="blank">
                {busy
                  ? "Loading details…"
                  : "Select a request to see its details."}
              </p>
            )}
          </section>
        </div>
        <footer>
          <span className="footmark">
            <GitPullRequest size={14} />
            Relay
          </span>
          <span>Private demo workspace · Includes sample requests</span>
        </footer>
      </main>
      {draft && (
        <Draft
          browserAI={browserAI}
          onClose={() => setDraft(false)}
          onSave={(t) => {
            save(t);
            setDraft(false);
            setNotice("Draft created.");
          }}
        />
      )}
      {confirm && item && (
        <Dialog
          title={
            confirm === "reject"
              ? "Reject this request?"
              : "Cancel this request?"
          }
          onClose={() => setConfirm(null)}
        >
          <p className="confirm-text">
            This decision will be recorded in the activity for “{item.title}”.
          </p>
          <div className="form decision-form">
            <label>
              Reason (optional)
              <textarea
                rows={3}
                maxLength={500}
                value={reason}
                placeholder={
                  confirm === "reject"
                    ? "What would need to change?"
                    : "Why is this request being closed?"
                }
                onChange={(e) => setReason(e.target.value)}
              />
            </label>
          </div>
          <div className="buttons">
            <button className="secondary" onClick={() => setConfirm(null)}>
              Go back
            </button>
            <button className="primary" onClick={() => act(confirm, reason)}>
              {confirm === "reject"
                ? "Confirm rejection"
                : "Confirm cancellation"}
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
