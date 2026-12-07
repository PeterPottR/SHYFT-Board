"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { updateProject } from "@/core/commands";
import type { ProjectBackground } from "@/core/board/records";
import { importImageFile } from "@/data/assets";
import { fetchRemoteImage } from "@/integrations/remote-image/fetch";
import { CATEGORY_LABELS, TEXTURE_LIBRARY } from "@/integrations/textures/library";
import { generateTexture, STUDIO_TEXTURES, studioThumbUrl } from "@/integrations/textures/procedural";
import { getWorkspace, useDoc } from "@/state/workspace";
import { Icon } from "./icons";

const DEFAULTS = { blur: 6, dim: 0.55, saturation: 0.9 };

interface Tile {
  id: string;
  label: string;
  thumbUrl: string | null; // null = studio texture, preview generated lazily
  load: () => Promise<Blob>;
}

const STUDIO_TILES: Tile[] = STUDIO_TEXTURES.map((t) => ({
  id: t.id,
  label: t.label,
  thumbUrl: null,
  load: () => generateTexture(t.id),
}));

const remoteTabs = [
  ...Object.keys(CATEGORY_LABELS),
  ...new Set(TEXTURE_LIBRARY.map((t) => t.category).filter((c) => !(c in CATEGORY_LABELS))),
].filter((c) => TEXTURE_LIBRARY.some((t) => t.category === c));

const TABS: { id: string; label: string }[] = [
  { id: "studio", label: "Studio" },
  ...remoteTabs.map((c) => ({ id: c, label: CATEGORY_LABELS[c] ?? c })),
];

function tilesFor(tab: string): Tile[] {
  if (tab === "studio") return STUDIO_TILES;
  return TEXTURE_LIBRARY.filter((t) => t.category === tab).map((t) => ({
    id: t.id,
    label: t.label,
    thumbUrl: t.thumbUrl,
    load: () => fetchRemoteImage(t.fullUrl),
  }));
}

const currentBg = (projectId: string) => getWorkspace().bus.state.projects[projectId]?.background ?? null;

/** Header button + right-side popover (bottom sheet on phones) for the project's mood background. */
export function BackgroundButton({ projectId }: { projectId: string }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        title="Board background"
        aria-label="Board background"
        className={`label-caps flex items-center gap-1.5 rounded-full border px-2 py-1 transition-colors hover:border-border-strong hover:text-fg ${
          open ? "border-border-strong text-fg" : "border-border text-fg-muted"
        }`}
      >
        <Icon name="background" size={14} />
        <span className="hidden md:inline">Background</span>
      </button>
      {/* Portal: the header's entry animation leaves a transform, which would trap `position: fixed`. */}
      {open &&
        createPortal(
          <BackgroundPanel projectId={projectId} buttonRef={buttonRef} onClose={() => setOpen(false)} />,
          document.body,
        )}
    </>
  );
}

function BackgroundPanel({
  projectId,
  buttonRef,
  onClose,
}: {
  projectId: string;
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  onClose: () => void;
}) {
  const bg = useDoc((s) => s.projects[projectId]?.background ?? null);
  const panelRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState("studio");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panelRef.current?.contains(t) && !buttonRef.current?.contains(t)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, buttonRef]);

  const { bus } = getWorkspace();

  const apply = async (key: string, libraryId: string | null, load: () => Promise<Blob>, name: string) => {
    if (busy) return;
    setBusy(key);
    setError(null);
    try {
      await new Promise((r) => setTimeout(r, 16)); // let the spinner paint before CPU-heavy generation
      const img = await importImageFile(getWorkspace().assets, await load(), name);
      const cur = currentBg(projectId);
      const next: ProjectBackground = {
        source: "asset",
        assetId: img.assetId,
        thumbId: img.thumbId,
        blur: cur?.blur ?? DEFAULTS.blur,
        dim: cur?.dim ?? DEFAULTS.dim,
        saturation: cur?.saturation ?? DEFAULTS.saturation,
        libraryId,
      };
      bus.dispatch(updateProject({ id: projectId, patch: { background: next } }), { label: "Set background" });
    } catch (err) {
      console.error("Background import failed", err);
      setError("Could not load that image. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  // Every move dispatches (instant preview); the shared mergeKey folds one drag into one undo step.
  const adjust = (patch: Partial<ProjectBackground>) => {
    const cur = currentBg(projectId);
    if (!cur) return;
    bus.dispatch(updateProject({ id: projectId, patch: { background: { ...cur, ...patch } } }), {
      mergeKey: `bg:${projectId}`,
      label: "Adjust background",
    });
  };
  const seal = () => bus.history.seal();

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Board background"
      className="bg-panel fixed inset-x-0 bottom-0 z-40 flex max-h-[78dvh] flex-col rounded-t-[10px] border border-border bg-bg-elev pb-[env(safe-area-inset-bottom)] shadow-[0_24px_60px_-12px_rgb(0_0_0/0.7)] sm:inset-x-auto sm:bottom-auto sm:right-3 sm:top-[calc(3.5rem+env(safe-area-inset-top))] sm:max-h-[calc(100dvh-5rem)] sm:w-[372px] sm:rounded-[8px] sm:pb-0"
    >
      <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-border-strong sm:hidden" />
      <div className="flex items-center justify-between px-4 pb-3 pt-3 sm:pt-4">
        <p className="eyebrow">
          Board <span className="font-serif text-[13px] normal-case italic tracking-normal text-fg">mood</span>
        </p>
        <button onClick={onClose} aria-label="Close" className="text-fg-faint transition-colors hover:text-fg">
          <Icon name="close" size={16} />
        </button>
      </div>

      <div className="space-y-3 border-b border-border px-4 pb-4">
        <Slider
          label="Blur"
          value={bg?.blur ?? DEFAULTS.blur}
          min={0}
          max={40}
          display={(v) => `${v}px`}
          disabled={!bg}
          onChange={(v) => adjust({ blur: v })}
          onCommit={seal}
        />
        <Slider
          label="Darken"
          value={Math.round((bg?.dim ?? DEFAULTS.dim) * 100)}
          min={0}
          max={90}
          display={(v) => `${v}%`}
          disabled={!bg}
          onChange={(v) => adjust({ dim: v / 100 })}
          onCommit={seal}
        />
        <Slider
          label="Saturation"
          value={Math.round((bg?.saturation ?? DEFAULTS.saturation) * 100)}
          min={0}
          max={150}
          display={(v) => `${v}%`}
          disabled={!bg}
          onChange={(v) => adjust({ saturation: v / 100 })}
          onCommit={seal}
        />
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={!!busy}
            className="label-caps flex-1 rounded-[6px] border border-border px-3 py-2 text-fg-muted transition-colors hover:border-border-strong hover:text-fg disabled:opacity-50"
          >
            {busy === "upload" ? "Uploading…" : "Upload image"}
          </button>
          <button
            onClick={() =>
              bus.dispatch(updateProject({ id: projectId, patch: { background: null } }), { label: "Remove background" })
            }
            disabled={!bg}
            className="label-caps rounded-[6px] border border-border px-3 py-2 text-fg-muted transition-colors hover:border-danger/60 hover:text-danger disabled:opacity-40 disabled:hover:border-border disabled:hover:text-fg-muted"
          >
            Remove
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void apply("upload", null, async () => file, file.name.replace(/\.[^.]+$/, ""));
            }}
          />
        </div>
        {error && <p className="text-xs text-danger">{error}</p>}
      </div>

      <div
        role="tablist"
        aria-label="Texture library"
        className="edge-fade-x flex gap-4 overflow-x-auto px-4 pt-3 [scrollbar-width:none]"
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`label-caps shrink-0 border-b pb-2 transition-colors ${
              tab === t.id ? "border-accent text-fg" : "border-transparent text-fg-faint hover:text-fg-muted"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto border-t border-border p-3">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-3">
          {tilesFor(tab).map((t) => (
            <TextureTile
              key={t.id}
              tile={t}
              selected={bg?.libraryId === t.id}
              loading={busy === t.id}
              onPick={() => bg?.libraryId !== t.id && void apply(t.id, t.id, t.load, t.label)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  display,
  disabled,
  onChange,
  onCommit,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  display: (v: number) => string;
  disabled: boolean;
  onChange: (v: number) => void;
  onCommit: () => void;
}) {
  return (
    <label className={`block ${disabled ? "opacity-40" : ""}`}>
      <span className="flex items-baseline justify-between">
        <span className="label-caps text-fg-muted">{label}</span>
        <span className="font-mono text-[11px] tabular-nums text-fg-faint">{display(value)}</span>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        style={{ ["--pct" as string]: `${((value - min) / (max - min)) * 100}%` }}
        className="bg-range mt-1.5 w-full"
      />
    </label>
  );
}

function TextureTile({
  tile,
  selected,
  loading,
  onPick,
}: {
  tile: Tile;
  selected: boolean;
  loading: boolean;
  onPick: () => void;
}) {
  const [studioThumb, setStudioThumb] = useState<string | null>(null);
  useEffect(() => {
    if (tile.thumbUrl) return;
    let alive = true;
    void studioThumbUrl(tile.id).then((u) => alive && setStudioThumb(u));
    return () => {
      alive = false;
    };
  }, [tile.id, tile.thumbUrl]);
  const src = tile.thumbUrl ?? studioThumb;
  return (
    <button
      onClick={onPick}
      title={tile.label}
      aria-label={tile.label}
      aria-pressed={selected}
      data-texture-id={tile.id}
      className={`group relative aspect-[4/3] overflow-hidden rounded-[6px] bg-bg-elev-2 outline-none ring-offset-2 ring-offset-bg-elev transition-[box-shadow] focus-visible:ring-2 focus-visible:ring-accent ${
        selected ? "ring-2 ring-accent" : ""
      }`}
    >
      {src && (
        // eslint-disable-next-line @next/next/no-img-element -- remote thumbs / blob URLs, displayed as-is
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="anim-fade h-full w-full object-cover transition-transform duration-500 ease-[var(--ease-cine)] group-hover:scale-105"
        />
      )}
      <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-1.5 pb-1 pt-4 text-left text-[10px] text-white/85 opacity-0 transition-opacity group-hover:opacity-100">
        {tile.label}
      </span>
      {loading && (
        <span className="absolute inset-0 grid place-items-center bg-black/55">
          <span className="label-caps pulse-dot text-fg">Loading</span>
        </span>
      )}
    </button>
  );
}
