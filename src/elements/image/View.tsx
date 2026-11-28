"use client";

import { useEffect, useState } from "react";
import { useZoomAbove } from "@/canvas/runtime";
import { getWorkspace } from "@/state/workspace";
import type { ElementRenderProps } from "../registry";
import type { ImageContent } from "./model";

/** Progressive image: average colour → thumbnail → full resolution only when shown large. */
export function ImageView({ element, lod }: ElementRenderProps) {
  const c = element.content as ImageContent;
  // Load the original once the card shows more device pixels than the 480px thumbnail has.
  const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
  const wantFull = useZoomAbove(480 / (element.w * dpr)) && lod !== "low";
  const thumb = useAssetUrl(c.thumbId ?? c.assetId);
  const full = useAssetUrl(wantFull ? c.assetId : null);
  return (
    <div className="relative h-full w-full overflow-hidden rounded-[inherit]" style={{ background: c.color }}>
      {thumb && <Layer src={thumb} alt={c.name} />}
      {full && <Layer src={full} alt="" />}
    </div>
  );
}

/** Each layer fades in once decoded, so the full image lands on top of the thumbnail without a flash. */
function Layer({ src, alt }: { src: string; alt: string }) {
  const [loaded, setLoaded] = useState(false);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- blob URLs from the local asset store
    <img
      src={src}
      alt={alt}
      draggable={false}
      decoding="async"
      onLoad={() => setLoaded(true)}
      className="absolute inset-0 h-full w-full object-cover transition-opacity duration-300"
      style={{ opacity: loaded ? 1 : 0 }}
    />
  );
}

function useAssetUrl(id: string | null): string | null {
  const [url, setUrl] = useState<{ id: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    getWorkspace()
      .assets.url(id)
      .then((u) => alive && setUrl({ id, url: u }));
    return () => {
      alive = false;
    };
  }, [id]);
  return id && url?.id === id ? url.url : null;
}
