/** Edit-suite timecode `HH:MM:SS:FF` (non-drop frame, 25 fps by default). Negative or non-finite input reads as zero. */
export function fmtTimecode(sec: number, fps = 25): string {
  const frames = Math.floor(Math.max(0, Number.isFinite(sec) ? sec : 0) * fps + 1e-6);
  const s = Math.floor(frames / fps);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60, frames % fps].map((n) => String(n).padStart(2, "0")).join(":");
}
