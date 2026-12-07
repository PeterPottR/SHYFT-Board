import type { Metadata, Viewport } from "next";
import { Doto, Space_Grotesk, Space_Mono } from "next/font/google";
import { NoPageZoom } from "@/views/NoPageZoom";
import "./globals.css";

// Nothing-style type (nothing.tech): grotesk UI, mono labels, dot-matrix display. Free stand-ins for NType / Ndot.
const grotesk = Space_Grotesk({ variable: "--font-grotesk", subsets: ["latin", "latin-ext"] });
const mono = Space_Mono({ variable: "--font-mono-face", subsets: ["latin", "latin-ext"], weight: ["400", "700"] });
const dot = Doto({ variable: "--font-dot", subsets: ["latin", "latin-ext"], weight: ["600", "800"] });

export const metadata: Metadata = {
  title: "SHYFT Board",
  description: "AI-native pre-production canvas for filmmakers",
  // Installable full-screen app ("Add to Home Screen"), like the FORGE app.
  appleWebApp: { capable: true, title: "SHYFT Board", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#000000",
  width: "device-width",
  initialScale: 1,
  // The canvas owns pinch-zoom; page zoom would fight it on phones.
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${grotesk.variable} ${mono.variable} ${dot.variable} h-full antialiased`}>
      <body className="min-h-full bg-bg text-fg">
        <NoPageZoom />
        {children}
      </body>
    </html>
  );
}
