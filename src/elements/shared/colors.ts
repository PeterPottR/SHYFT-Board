import type { ColorTag } from "@/core/board/records";

/** Tasteful, muted tag colours that read well on the near-black canvas. */
export const TAG_COLORS: Record<Exclude<ColorTag, "none">, string> = {
  red: "#e5675e",
  orange: "#e8955a",
  yellow: "#e8c547",
  green: "#6cc28a",
  teal: "#4fbfb4",
  blue: "#6c9cf0",
  purple: "#a585ec",
  pink: "#e77fb3",
  gray: "#8b8b94",
};
