import type { Metadata } from "next";
import "./globals.css";
import { Sidebar } from "@/components/layout/sidebar";

export const metadata: Metadata = {
  title: "Hybrid Cloud Control Panel",
  description: "Monitor and manage your hybrid cloud infrastructure — AWS + On-Premises",
  keywords: ["hybrid cloud", "AWS", "dashboard", "VPN", "EC2", "RDS", "S3"],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="scroll-smooth">
      <body className="bg-slate-50 text-slate-900">
        <Sidebar />
        <main className="ml-64 min-h-screen">
          <div className="p-8 max-w-7xl">{children}</div>
        </main>
      </body>
    </html>
  );
}
