"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "./icons";

const onChange = (cb: () => void) => {
  document.addEventListener("fullscreenchange", cb);
  return () => document.removeEventListener("fullscreenchange", cb);
};
const never = () => () => {};

/** Top-right toggle for browser fullscreen; Esc leaves it (handled by the browser). Hidden where unsupported (iPhone Safari). */
export function FullscreenButton() {
  const supported = useSyncExternalStore(
    never,
    () => document.fullscreenEnabled,
    () => false,
  );
  const active = useSyncExternalStore(
    onChange,
    () => !!document.fullscreenElement,
    () => false,
  );
  if (!supported) return null;
  const label = active ? "Exit full screen (Esc)" : "Full screen";
  return (
    <button
      onClick={() => void (active ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}
      aria-label={label}
      aria-pressed={active}
      title={label}
      className="grid h-8 w-8 place-items-center rounded-[4px] text-fg-muted transition-[color,background-color,transform] duration-200 hover:bg-bg-elev-2 hover:text-fg active:scale-90"
    >
      <Icon name={active ? "collapse" : "expand"} size={16} />
    </button>
  );
}
