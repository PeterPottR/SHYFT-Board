import type { MetadataRoute } from "next";

/** Web app manifest: launches full screen (no browser chrome) from the home screen. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SHYFT Board",
    short_name: "SHYFT Board",
    description: "Pre-production, on one canvas.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#0d0b0b",
    theme_color: "#0d0b0b",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
