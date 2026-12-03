"use client";

import { useEffect, useRef, useState } from "react";

/** Short synthesized tick (no audio files); the bar downbeat is higher and louder. */
function tick(ctx: AudioContext, at: number, accent: boolean) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.frequency.value = accent ? 1760 : 1175;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(accent ? 0.45 : 0.25, at + 0.002);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + 0.06);
}

interface Options {
  bpm: number;
  beatsPerBar: number;
  totalBeats: number;
  /** Called every animation frame while playing (and once on stop with -1), outside React render. */
  onFrame: (beat: number) => void;
}

/**
 * Local transport: an rAF-driven beat position (never stored in the document) plus an optional
 * Web Audio metronome scheduled slightly ahead of the playhead. Tempo changes apply mid-play.
 */
export function usePlayback({ bpm, beatsPerBar, totalBeats, onFrame }: Options) {
  const [playing, setPlaying] = useState(false);
  const [clickOn, setClickOn] = useState(false);
  const cfg = useRef({ bpm, beatsPerBar, totalBeats, clickOn, onFrame });
  const audio = useRef<AudioContext | null>(null);

  useEffect(() => {
    cfg.current = { bpm, beatsPerBar, totalBeats, clickOn, onFrame };
  });

  useEffect(() => {
    if (!playing) return;
    let beat = 0;
    let nextClick = 0;
    let last = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const c = cfg.current;
      beat += (((now - last) / 1000) * c.bpm) / 60;
      last = now;
      if (beat >= c.totalBeats) {
        setPlaying(false);
        return;
      }
      const ctx = audio.current;
      const ahead = (0.12 * c.bpm) / 60; // schedule ~120 ms of clicks ahead of the frame clock
      if (c.clickOn && ctx) {
        for (; nextClick < beat + ahead; nextClick++) {
          if (nextClick < beat - 0.05) continue; // late (tab was hidden): skip, don't burst
          tick(ctx, ctx.currentTime + Math.max(0, ((nextClick - beat) * 60) / c.bpm), nextClick % c.beatsPerBar === 0);
        }
      } else nextClick = Math.ceil(beat);
      c.onFrame(beat);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      cfg.current.onFrame(-1);
    };
  }, [playing]);

  useEffect(() => () => void audio.current?.close(), []);

  // AudioContext must be created/resumed inside a user gesture (autoplay policy).
  const ensureAudio = () => {
    const AC = typeof window !== "undefined" ? window.AudioContext : undefined;
    if (!AC) return;
    audio.current ??= new AC();
    void audio.current.resume();
  };

  return {
    playing,
    clickOn,
    toggle() {
      if (!playing && clickOn) ensureAudio();
      setPlaying(!playing);
    },
    toggleClick() {
      if (!clickOn) ensureAudio();
      setClickOn(!clickOn);
    },
  };
}
