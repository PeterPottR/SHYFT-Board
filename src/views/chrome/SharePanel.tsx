"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { updateProject } from "@/core/commands";
import { cloudEnabled } from "@/data/cloud/client";
import { newShareToken } from "@/data/cloud/share-snapshot";
import { publishShare, shareLink, stopShare, useShareStatus } from "@/data/cloud/share";
import { getWorkspace, useDoc, useWorkspaceMeta } from "@/state/workspace";
import { Icon } from "./icons";

/** While a project is shared, every finished save republishes the snapshot (debounced). */
export function useAutoPublish(projectId: string) {
  const token = useDoc((s) => s.projects[projectId]?.share?.token ?? null);
  useEffect(() => {
    if (!cloudEnabled || !token) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsub = useWorkspaceMeta.subscribe((s, prev) => {
      if (s.saveStatus !== "saved" || prev.saveStatus === "saved") return;
      clearTimeout(timer);
      timer = setTimeout(() => void publishShare(projectId, token).catch(() => {}), 2000);
    });
    return () => {
      unsub();
      clearTimeout(timer);
    };
  }, [projectId, token]);
}

export function ShareButton({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const shared = useDoc((s) => !!s.projects[projectId]?.share);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useAutoPublish(projectId);
  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Share"
        title="Share a view-only link"
        className={`label-caps flex items-center gap-1.5 rounded-[4px] px-2 py-1 transition-colors ${
          shared
            ? "bg-brand text-white hover:bg-brand-hover"
            : "border border-border text-fg-muted hover:border-border-strong hover:text-fg"
        }`}
      >
        <Icon name="share" size={14} />
        <span className="hidden md:inline">{shared ? "Shared" : "Share"}</span>
      </button>
      {open &&
        createPortal(<SharePanel projectId={projectId} buttonRef={buttonRef} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function SharePanel({
  projectId,
  buttonRef,
  onClose,
}: {
  projectId: string;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const share = useDoc((s) => s.projects[projectId]?.share ?? null);
  const status = useShareStatus();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"link" | "present" | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !buttonRef.current?.contains(t)) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("pointerdown", down);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", down);
      window.removeEventListener("keydown", key);
    };
  }, [onClose, buttonRef]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      console.error(err);
      setError("Something went wrong. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };
  const { bus } = getWorkspace();
  const create = () =>
    run(async () => {
      const token = newShareToken();
      bus.dispatch(updateProject({ id: projectId, patch: { share: { token, createdAt: new Date().toISOString() } } }), {
        label: "Share project",
      });
      await publishShare(projectId, token);
    });
  const stop = () =>
    run(async () => {
      if (!share) return;
      await stopShare(share.token);
      bus.dispatch(updateProject({ id: projectId, patch: { share: null } }), { label: "Stop sharing" });
      setConfirmStop(false);
    });
  const link = share ? shareLink(share.token) : "";
  const copy = (text: string, which: "link" | "present") =>
    void navigator.clipboard.writeText(text).then(() => (setCopied(which), setTimeout(() => setCopied(null), 1600)));

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Share board"
      className="bg-panel fixed inset-x-0 bottom-0 z-40 rounded-t-[10px] border border-border bg-bg-elev p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_24px_60px_-12px_rgb(0_0_0/0.7)] sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-[calc(3.5rem+env(safe-area-inset-top))] sm:w-[380px] sm:rounded-[8px] sm:pb-4"
    >
      <div className="flex items-center justify-between">
        <p className="eyebrow">
          Share <span className="font-serif text-[13px] normal-case italic tracking-normal text-fg">view only</span>
        </p>
        <button onClick={onClose} aria-label="Close" className="text-fg-faint transition-colors hover:text-fg">
          <Icon name="close" size={16} />
        </button>
      </div>

      {!cloudEnabled ? (
        <p className="mt-4 text-sm leading-relaxed text-fg-muted">
          Sharing needs cloud sync. Open the hosted app and sign in to share this board.
        </p>
      ) : !share ? (
        <>
          <p className="mt-4 text-sm leading-relaxed text-fg-muted">
            Send a link to a client. They see this board as it is: they can zoom, pan, play videos and open links, but can&apos;t
            change anything. The link updates when you edit.
          </p>
          <button
            onClick={() => void create()}
            disabled={busy}
            className="label-caps mt-5 h-10 w-full rounded-[var(--radius)] bg-brand text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {busy ? "Creating link…" : "Create view-only link"}
          </button>
        </>
      ) : (
        <>
          <div className="mt-4 flex items-center gap-2">
            <input
              readOnly
              value={link}
              aria-label="Share link"
              onFocus={(e) => e.currentTarget.select()}
              className="h-9 min-w-0 flex-1 rounded-[4px] border border-border bg-bg px-2 text-xs text-fg outline-none focus:border-accent"
            />
            <button
              onClick={() =>
                copy(link, "link")
              }
              className="label-caps h-9 rounded-[4px] bg-brand px-3 text-white transition-colors hover:bg-brand-hover"
            >
              {copied === "link" ? "Copied" : "Copy"}
            </button>
          </div>
          <button
            onClick={() => copy(`${link}?present=1`, "present")}
            title="The link opens straight into presenter mode: sections become slides"
            className="label-caps mt-2 flex h-9 w-full items-center justify-center gap-2 rounded-[4px] border border-border text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
          >
            <svg width="9" height="9" viewBox="0 0 12 12" aria-hidden>
              <path d="M3 1.8v8.4L10 6z" fill="currentColor" />
            </svg>
            {copied === "present" ? "Copied presenter link" : "Copy presenter link"}
          </button>
          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 text-fg-faint">
              <span
                className={`h-1.5 w-1.5 rounded-full ${status.state === "error" ? "bg-danger" : status.state === "publishing" ? "pulse-dot bg-accent" : "bg-ok"}`}
              />
              {status.state === "publishing"
                ? "Updating link…"
                : status.state === "error"
                  ? "Last update failed"
                  : status.at
                    ? `Live · updated ${new Date(status.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                    : "Live · updates when you edit"}
            </span>
            <span className="flex items-center gap-3">
              <button
                onClick={() => void run(() => publishShare(projectId, share.token))}
                disabled={busy}
                className="label-caps text-fg-muted hover:text-fg"
              >
                Update now
              </button>
              <a href={link} target="_blank" rel="noopener noreferrer" className="label-caps text-accent hover:text-fg">
                Open ↗
              </a>
            </span>
          </div>
          <div className="mt-5 border-t border-border pt-4">
            {confirmStop ? (
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-fg-muted">The link will stop working.</span>
                <span className="flex gap-2">
                  <button
                    onClick={() => void stop()}
                    disabled={busy}
                    className="label-caps rounded-[4px] bg-brand px-3 py-1.5 text-white hover:bg-brand-hover"
                  >
                    Stop sharing
                  </button>
                  <button onClick={() => setConfirmStop(false)} className="label-caps px-2 text-fg-muted hover:text-fg">
                    Cancel
                  </button>
                </span>
              </div>
            ) : (
              <button
                onClick={() => setConfirmStop(true)}
                className="label-caps text-fg-faint transition-colors hover:text-danger"
              >
                Stop sharing
              </button>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
