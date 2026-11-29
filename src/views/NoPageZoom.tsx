"use client";

import { useEffect } from "react";

/**
 * iOS Safari ignores `user-scalable=no`: a pinch that starts on the header or a toolbar zooms the whole page,
 * pushing the fixed chrome off-screen. Block page-level gesture zoom; the canvas handles its own pinch.
 */
export function NoPageZoom() {
  useEffect(() => {
    const stop = (e: Event) => e.preventDefault();
    const opts = { passive: false } as const;
    for (const t of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(t, stop, opts);
    return () => {
      for (const t of ["gesturestart", "gesturechange", "gestureend"]) document.removeEventListener(t, stop);
    };
  }, []);
  return null;
}
