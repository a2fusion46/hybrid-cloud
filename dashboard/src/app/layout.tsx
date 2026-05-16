import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "@/components/layout/sidebar";

export const metadata: Metadata = {
  title: "Hybrid Cloud Command Center",
  description: "Monitor and manage your hybrid cloud infrastructure — AWS + On-Premises",
  keywords: ["hybrid cloud", "AWS", "dashboard", "VPN", "EC2", "RDS", "S3"],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="scroll-smooth dark">
      <body className="bg-dark-bg text-foreground min-h-screen relative selection:bg-cyan-500/30">
        {/* Animated Background Grid */}
        <div className="fixed inset-0 z-[-1] pointer-events-none">
          <div className="absolute inset-0 bg-grid-pattern opacity-20" />
          <div className="absolute inset-0 bg-gradient-to-b from-dark-bg via-transparent to-dark-bg" />
          <div className="absolute inset-0 bg-gradient-to-r from-dark-bg via-transparent to-dark-bg" />
        </div>

        <div className="flex h-screen overflow-hidden">
          <Sidebar />
          <main className="flex-1 overflow-y-auto overflow-x-hidden pt-6 pb-12 px-8">
            <div className="max-w-7xl mx-auto">{children}</div>
          </main>
        </div>
      </body>
    </html>
  );
}
