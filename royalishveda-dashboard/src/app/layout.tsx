import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RoyalishVeda — War Room",
  description: "Godseye v4.0 — Agentic Social Media Command Center",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-brand-black antialiased">{children}</body>
    </html>
  );
}
