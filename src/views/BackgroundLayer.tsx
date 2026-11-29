"use client";

import { useEffect, useState } from "react";
import { getWorkspace, useDoc } from "@/state/workspace";

interface Layer {
  assetId: string;
  url: string;
  loaded: boolean;
}

const FADE = "opacity 400ms var(--ease-cine)";

/** Old images are dropped only after the new one has faded in, so a slow download never flashes black. */
function scheduleDrop(setLayers: (fn: (ls: Layer[]) => Layer[]) => void, keep: string) {
  setTimeout(
    () =>
      setLayers((ls) =>
        ls.find((x) => x.assetId === keep)?.loaded ? ls.filter((x) => x.assetId === keep || !x.loaded) : ls,
      ),
    450,
  );
}

/**
 * Screen-space mood image behind the canvas. Subscribes only to `project.background`, so slider drags
 * re-render this layer and never the board. A new image fades in over the old one, then the old one is dropped.
 */
export function BackgroundLayer({ projectId }: { projectId: string }) {
  const bg = useDoc((s) => s.projects[projectId]?.background ?? null);
  const assetId = bg?.assetId ?? null;
  const [layers, setLayers] = useState<Layer[]>([]);

  useEffect(() => {
    if (!assetId) {
      const t = setTimeout(() => setLayers([]), 450); // after the fade-out
      return () => clearTimeout(t);
    }
    let alive = true;
    void getWorkspace()
      .assets.url(assetId)
      .then((url) => {
        if (!alive || !url) return;
        setLayers((ls) => {
          const known = ls.find((l) => l.assetId === assetId);
          return [...ls.filter((l) => l.assetId !== assetId), known ?? { assetId, url, loaded: false }];
        });
        // An already-loaded image (e.g. after undo) fires no new onLoad, so prune from here too.
        scheduleDrop(setLayers, assetId);
      });
    return () => {
      alive = false;
    };
  }, [assetId]);

  const onLoad = (id: string) => {
    setLayers((ls) => ls.map((x) => (x.assetId === id ? { ...x, loaded: true } : x)));
    scheduleDrop(setLayers, id);
  };

  if (!layers.length) return null;
  const blur = bg?.blur ?? 0;
  return (
    <div data-project-background aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0"
        style={{
          filter: `blur(${blur}px) saturate(${bg?.saturation ?? 1})`,
          // Oversize so blurred edges never pull in the page colour.
          transform: `scale(${1.06 + blur * 0.0025})`,
          willChange: "transform",
        }}
      >
        {layers.map((l) => (
          // eslint-disable-next-line @next/next/no-img-element -- blob/storage URLs from the asset store
          <img
            key={l.assetId}
            src={l.url}
            alt=""
            decoding="async"
            onLoad={() => onLoad(l.assetId)}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ opacity: l.assetId === assetId && l.loaded ? 1 : 0, transition: FADE }}
          />
        ))}
      </div>
      <div
        data-bg-dim
        className="absolute inset-0 bg-black"
        // Instant while adjusting; fades out together with the image on Remove.
        style={{ opacity: bg ? bg.dim : 0, transition: bg ? "none" : FADE }}
      />
      <div
        className="absolute inset-0"
        style={{
          background: "radial-gradient(ellipse 120% 90% at 50% 45%, transparent 55%, rgb(0 0 0 / 0.5) 100%)",
          opacity: bg ? 1 : 0,
          transition: FADE,
        }}
      />
    </div>
  );
}
