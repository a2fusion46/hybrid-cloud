"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Zap,
  Server,
  ScrollText,
  Settings,
  Cloud,
  Shield,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/burst", label: "Burst Control", icon: Zap },
  { href: "/resources", label: "Resources", icon: Server },
  { href: "/logs", label: "Logs", icon: ScrollText },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="fixed left-0 top-0 z-40 h-screen w-64 border-r border-slate-200 bg-white">
      {/* Logo */}
      <div className="flex items-center gap-3 px-6 py-6 border-b border-slate-200">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-blue-600 to-blue-700 shadow-md">
          <Cloud className="h-5 w-5 text-white" />
        </div>
        <div>
          <h1 className="text-sm font-bold tracking-tight text-slate-900">
            Hybrid Cloud
          </h1>
          <p className="text-[10px] font-semibold text-slate-500 tracking-widest uppercase">
            Control Panel
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex flex-col gap-1 px-3 py-4">
        <p className="px-3 pb-2 text-[10px] font-semibold tracking-widest uppercase text-slate-400">
          Navigation
        </p>
        {navItems.map((item) => {
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                isActive ? "nav-link-active" : "nav-link"
              )}
            >
              <item.icon className={cn("h-4 w-4", isActive && "text-blue-600")} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {/* Status Footer */}
      <div className="absolute bottom-0 left-0 right-0 border-t border-slate-200 bg-slate-50 p-4">
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <Shield className="h-3.5 w-3.5 text-emerald-600" />
          <span>VPN Connected</span>
          <span className="ml-auto h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
        </div>
        <p className="mt-1 text-[10px] text-slate-500">
          ap-south-1 · Ubuntu 22.04
        </p>
      </div>
    </aside>
  );
}
