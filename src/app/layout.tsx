import type { Metadata, Viewport } from "next";
import { Bodoni_Moda, Jost } from "next/font/google";
import "./globals.css";

// SHYFT brand type: Jost for UI, Bodoni Moda italic for accent words; display is Helvetica Neue (system stack in CSS).
const jost = Jost({ variable: "--font-jost", subsets: ["latin", "latin-ext"] });
const bodoni = Bodoni_Moda({
  variable: "--font-bodoni",
  subsets: ["latin", "latin-ext"],
  style: ["italic"],
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "SHYFT Board",
  description: "AI-native pre-production canvas for filmmakers",
};

export const viewport: Viewport = { themeColor: "#0d0b0b" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${jost.variable} ${bodoni.variable} h-full antialiased`}>
      <body className="min-h-full bg-bg text-fg">{children}</body>
    </html>
  );
}
