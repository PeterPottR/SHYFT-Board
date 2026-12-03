"use client";

import { useEffect, useRef, useState } from "react";

interface Options {
  totalSec: number;
  /** Called every animation frame while playing (and once on stop with -1), outside React render. */
  onFrame: (sec: number) => void;
}

/** Local transport: an rAF-driven playhead in seconds, never stored in the document. */
export function usePlayback({ totalSec, onFrame }: Options) {
  const [playing, setPlaying] = useState(false);
  const cfg = useRef({ totalSec, onFrame });

  useEffect(() => {
    cfg.current = { totalSec, onFrame };
  });

  useEffect(() => {
    if (!playing) return;
    let t = 0;
    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      t += (now - last) / 1000;
      last = now;
      if (t >= cfg.current.totalSec) return setPlaying(false);
      cfg.current.onFrame(t);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cfg.current.onFrame(-1);
    };
  }, [playing]);

  return { playing, toggle: () => setPlaying((p) => !p) };
}
