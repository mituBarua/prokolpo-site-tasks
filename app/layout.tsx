import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Prokolpo Site Tasks",
  description: "Site tasks, daily reports and mistri log for Prokolpo",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#9E1F64", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
