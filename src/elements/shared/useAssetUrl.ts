"use client";

import { useEffect, useState } from "react";
import { getWorkspace } from "@/state/workspace";

/** Object URL of a stored asset (null while loading or when id is null). */
export function useAssetUrl(id: string | null): string | null {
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
