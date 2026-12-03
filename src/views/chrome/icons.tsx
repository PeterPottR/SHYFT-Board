/** Small stroke icon set for chrome (no icon-library dependency). */
const paths: Record<string, string> = {
  note: "M5 4h14v12l-4 4H5zM15 20v-4h4M8 9h8M8 13h5",
  timeline: "M3 6h7v4H3zM11 6h10v4H11zM3 14h4v4H3zM9 14h7v4H9zM14 3v18",
  checklist: "M4 7l2 2 3.5-3.5M4 15l2 2 3.5-3.5M13 8h7M13 16h7",
  heading: "M6 5v14M18 5v14M6 12h12",
  frame: "M3 6h18v12H3zM3 9h18M3 15h18M7 6v3M17 15v3",
  margin: "M5 19V5M5 19h14M8 15l4-4 3 3 4-5",
  image: "M4 5h16v14H4zM4 15l4-4 5 5 3-3 4 4M15 9.5a1.5 1.5 0 100-.01",
  link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
  column: "M5 4h6v16H5zM13 4h6v10h-6z",
  sun: "M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 100-7M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4",
  colourScript: "M3 6h18v12H3zM9 6v12M15 6v12M3 13h18",
  section: "M3 6h18M3 6v13h18V6M3 6V4h8v2",
  minus: "M5 12h14",
  plus: "M12 5v14M5 12h14",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  lock: "M7 11V8a5 5 0 0110 0v3M5 11h14v9H5z",
  unlock: "M7 11V8a5 5 0 019.6-2M5 11h14v9H5z",
  trash: "M5 7h14M10 7V5h4v2M7 7l1 13h8l1-13",
  copy: "M8 8h11v11H8zM5 16V5h11",
  film: "M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  alignLeft: "M4 4v16M8 7h10v4H8zM8 14h6v4H8z",
  alignCenter: "M12 4v16M6 7h12v4H6zM9 14h6v4H9z",
  alignRight: "M20 4v16M6 7h10v4H6zM10 14h6v4h-6z",
  alignTop: "M4 4h16M7 8h4v10H7zM14 8h4v6h-4z",
  alignMiddle: "M4 12h16M7 6h4v12H7zM14 9h4v6h-4z",
  alignBottom: "M4 20h16M7 6h4v10H7zM14 10h4v6h-4z",
  distX: "M4 4v16M20 4v16M10 8h4v8h-4z",
  distY: "M4 4h16M4 20h16M8 10h8v4H8z",
  tidy: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  dashed: "M4 12h3M10 12h4M17 12h3",
  solid: "M4 12h16",
  back: "M4 4h11v10H4zM9 14v6h11V9h-5M15 17l3 3 3-3",
  front: "M9 10h11v10H9zM4 14V4h10M14 7l-3-3 3-3",
  swatch: "M6 4h12v16H6zM6 15h12M9 18h4",
  palette:
    "M12 4a8 8 0 100 16c1.2 0 1.6-.9 1.1-1.8-.6-1.1.1-2.2 1.3-2.2H17a3 3 0 003-3c0-5-3.6-9-8-9zM7.5 11.5h.01M10 7.5h.01M14.5 7.5h.01",
  background: "M12 4l9 5-9 5-9-5zM3 14l9 5 9-5",
  close: "M6 6l12 12M18 6L6 18",
  share: "M12 3v12M7 8l5-5 5 5M5 13v7h14v-7",
  expand: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5",
  collapse: "M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5",
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths | string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={paths[name] ?? paths.note} />
    </svg>
  );
}
