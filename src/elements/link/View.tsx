"use client";

import { useEffect, useState } from "react";
import { elementCommands } from "@/core/commands";
import { authHeaders } from "@/integrations/remote-image/fetch";
import { useCanvas } from "@/canvas/runtime";
import { getWorkspace } from "@/state/workspace";
import { Skeleton } from "../note/View";
import type { ElementRenderProps } from "../registry";
import { EditableText } from "../shared/EditableText";
import { linkSize, WEB_LINK_SIZE, type LinkContent } from "./model";
import { hostOf, parseVideoUrl, UnfurlResult } from "./parse";

const cmd = elementCommands(() => undefined);
/** Per card+url fetch outcome for this session, so a remount (culling, LOD) never refetches or retries a failure in a loop. */
const failed = new Set<string>();
const attempted = new Set<string>();

/** Stores unfurl metadata on the card. Derived data: no undo step. */
function useUnfurl(id: string, c: LinkContent, active: boolean): "idle" | "loading" | "failed" {
  const [, rerender] = useState(0);
  const url = c.url.trim();
  const key = `${id}:${url}`;
  const stale = !!url && c.fetchedFor !== url;
  useEffect(() => {
    if (!active || !stale || attempted.has(key) || !/^https?:\/\//i.test(url)) return;
    attempted.add(key);
    (async () => {
      try {
        const res = await fetch(`/api/unfurl?url=${encodeURIComponent(url)}`, { headers: await authHeaders() });
        if (!res.ok) throw new Error(`Unfurl ${res.status}`);
        const meta = UnfurlResult.parse(await res.json());
        const { bus } = getWorkspace();
        const el = bus.state.elements[id];
        if (!el) return;
        // A card made empty (toolbar / L) has the web size; a video or Instagram link gets its own shape instead.
        const toVideo = meta.kind !== "web" && !el.parentId && el.w === WEB_LINK_SIZE.w && el.h === WEB_LINK_SIZE.h;
        bus.dispatch(
          [
            cmd.updateContent({ id, content: { ...meta, fetchedFor: url } }),
            ...(toVideo ? [cmd.updateElements({ updates: [{ id, patch: { ...linkSize(meta.kind) } }] })] : []),
          ],
          { history: false },
        );
      } catch (err) {
        console.warn("Link preview failed", url, err);
        failed.add(key);
        rerender((n) => n + 1);
      }
    })();
  }, [id, key, url, stale, active]);
  if (!stale) return "idle";
  return failed.has(key) || !/^https?:\/\//i.test(url) ? "failed" : "loading";
}

export function LinkView({ element, lod, editing }: ElementRenderProps) {
  const c = element.content as LinkContent;
  const { readOnly } = useCanvas();
  const status = useUnfurl(element.id, c, !editing && !readOnly); // viewers never fetch: metadata ships with the share
  if (editing) {
    return (
      <div className="flex h-full flex-col justify-center gap-2 px-4">
        <span className="label-caps text-fg-faint">Link</span>
        {/* EditableText fills its parent's height; keep it one line tall. */}
        <div className="h-6">
          <EditableText
            elementId={element.id}
            field="url"
            value={c.url}
            multiline={false}
            className="text-[14px] text-fg"
            placeholder="Paste a YouTube, Vimeo, Instagram or web link"
            removeIfEmpty
          />
        </div>
      </div>
    );
  }
  if (lod === "low") return <Skeleton lines={3} />;
  const { kind, embedId } = parseVideoUrl(c.url);
  const meta = c.fetchedFor === c.url.trim() ? c : null;
  if (kind !== "web" && embedId)
    return <VideoCard kind={kind} embedId={embedId} c={c} meta={meta} loading={status === "loading"} />;
  return <WebCard c={c} meta={meta} loading={status === "loading"} />;
}

function VideoCard({
  kind,
  embedId,
  c,
  meta,
  loading,
}: {
  kind: "youtube" | "vimeo" | "instagram";
  embedId: string;
  c: LinkContent;
  meta: LinkContent | null;
  loading: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const thumb = kind === "youtube" ? `https://i.ytimg.com/vi/${embedId}/hqdefault.jpg` : meta?.thumbUrl;
  const src =
    kind === "youtube"
      ? `https://www.youtube-nocookie.com/embed/${embedId}?autoplay=1`
      : kind === "instagram"
        ? `https://www.instagram.com/${embedId}/embed/` // embedId is "<p|reel|tv>/<code>", validated by parseVideoUrl
        : `https://player.vimeo.com/video/${embedId}?autoplay=1`;
  const site = kind === "youtube" ? "YouTube" : kind === "instagram" ? "Instagram" : "Vimeo";
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[inherit]">
      <div className="relative min-h-0 flex-1 bg-black">
        {playing ? (
          <iframe
            src={src}
            title={meta?.title || `${site} video`}
            allow="autoplay; fullscreen; picture-in-picture"
            allowFullScreen
            data-interactive
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <>
            {kind === "instagram" && (
              // Instagram rarely gives a preview image to servers: a quiet gradient stands in.
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_110%,#f9ce34_0%,#ee2a7b_45%,#6228d7_100%)] opacity-25" />
            )}
            {thumb && <Thumb src={thumb} />}
            <button
              type="button"
              data-interactive
              aria-label={kind === "instagram" ? "Open Instagram post" : `Play ${site} video`}
              onClick={() => setPlaying(true)}
              className="group/play absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-sm transition-[background-color,transform] duration-200 ease-cine hover:scale-105 hover:bg-brand"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden className="translate-x-[1px]">
                <path d="M7 4.5v15l12.5-7.5z" fill="currentColor" />
              </svg>
            </button>
          </>
        )}
      </div>
      <div className="flex h-11 shrink-0 items-center gap-2 px-3">
        <span className={`min-w-0 flex-1 truncate text-[13px] ${meta?.title ? "text-fg" : "text-fg-muted"}`}>
          {meta?.title || (loading ? "Loading…" : hostOf(c.url))}
        </span>
        <span className="label-caps shrink-0 text-fg-faint">{site}</span>
      </div>
    </div>
  );
}

function WebCard({ c, meta, loading }: { c: LinkContent; meta: LinkContent | null; loading: boolean }) {
  const host = hostOf(c.url);
  const safe = /^https?:\/\//i.test(c.url.trim());
  return (
    <div className="flex h-full flex-col overflow-hidden rounded-[inherit]">
      <div className="relative flex h-[52%] shrink-0 items-center justify-center overflow-hidden bg-bg-elev">
        {/* Placeholder under the og image, and the whole picture when the page has none. */}
        <span className="truncate px-4 font-display text-[22px] font-semibold tracking-tight text-fg-faint/60">{host}</span>
        {meta?.thumbUrl && <Thumb src={meta.thumbUrl} />}
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 px-4 py-3">
        {loading ? (
          <div className="flex flex-col gap-2 pt-1" aria-label="Loading preview">
            <div className="h-3 w-4/5 animate-pulse rounded bg-fg/10" />
            <div className="h-3 w-3/5 animate-pulse rounded bg-fg/10" />
          </div>
        ) : (
          <>
            <p className="line-clamp-2 text-[14px] font-medium leading-snug text-fg">{meta?.title || host}</p>
            {meta?.description ? (
              <p className="line-clamp-2 text-[12.5px] leading-snug text-fg-muted">{meta.description}</p>
            ) : (
              !meta?.title && <p className="truncate text-[12.5px] text-fg-faint">{c.url}</p>
            )}
          </>
        )}
        <div className="mt-auto flex items-center gap-2">
          <span className="label-caps min-w-0 flex-1 truncate text-fg-faint">{meta?.siteName || host}</span>
          {safe && (
            <a
              href={c.url.trim()}
              target="_blank"
              rel="noopener noreferrer"
              data-interactive
              className="shrink-0 rounded-[4px] px-1.5 py-0.5 text-[12px] text-fg-muted transition-colors hover:bg-bg-elev hover:text-accent"
            >
              Open ↗
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

function Thumb({ src }: { src: string }) {
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  if (state === "error") return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- third-party thumbnail, not a local asset
    <img
      src={src}
      alt=""
      draggable={false}
      decoding="async"
      loading="lazy"
      referrerPolicy="no-referrer"
      onLoad={() => setState("ok")}
      onError={() => setState("error")}
      className="absolute inset-0 h-full w-full object-cover transition-opacity duration-300"
      style={{ opacity: state === "ok" ? 1 : 0 }}
    />
  );
}
