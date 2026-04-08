import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RoyalishVeda — Content Ops",
  description: "AI-powered social media operations for RoyalishVeda",
  icons: { icon: "/favicon.ico" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-brand-bg text-brand-text min-h-screen">
        {children}
      </body>
    </html>
  );
}
