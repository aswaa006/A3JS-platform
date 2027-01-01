import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "A3JS — Procedural Three.js Creation Ecosystem",
  description:
    "AI-assisted procedural 3D creation platform. Build editable Three.js objects, rooms, and environments with A3JS.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-[#090d16] text-slate-100">
        {children}
      </body>
    </html>
  );
}
