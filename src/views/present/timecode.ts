/** Edit-suite timecode HH:MM:SS:FF (25 fps), used by the viewfinder and the brainstorm sprint timer. */
export function timecode(ms: number, fps = 25): string {
  const frames = Math.max(0, Math.floor((ms * fps) / 1000));
  const f = frames % fps;
  const s = Math.floor(frames / fps);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(f)}`;
}

const reduce = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Writes `text(now)` into `el` every frame without React renders; once a second under reduced motion.
 * Returns the stop function.
 */
export function tick(el: HTMLElement, text: (now: number) => string): () => void {
  let id = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const write = () => {
    el.textContent = text(performance.now());
  };
  write();
  if (reduce()) timer = setInterval(write, 1000);
  else {
    const loop = () => {
      write();
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
  }
  return () => {
    cancelAnimationFrame(id);
    clearInterval(timer);
  };
}
