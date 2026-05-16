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
  Activity,
} from "lucide-react";
import { cn } from "@/lib/utils";

const navItems = [
  { href: "/", label: "Command Center", icon: LayoutDashboard },
  { href: "/burst", label: "Stress Test Burst", icon: Zap },
  { href: "/resources", label: "Resource Grid", icon: Server },
  { href: "/logs", label: "System Streams", icon: ScrollText },
  { href: "/settings", label: "Configuration", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-72 border-r border-white/5 bg-dark-panel/50 backdrop-blur-xl relative flex flex-col hidden lg:flex">
      {/* Scanner Effect */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none rounded-r-2xl">
        <div className="w-full h-1 bg-cyan-500/20 blur-[2px] animate-scanline" />
      </div>

      {/* Logo */}
      <div className="flex items-center gap-4 px-8 py-8 border-b border-white/5">
        <div className="relative flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-500/10 border border-cyan-500/30 shadow-[0_0_15px_rgba(6,182,212,0.3)]">
          <Cloud className="h-6 w-6 text-cyan-400" />
          <div className="absolute inset-0 rounded-xl bg-cyan-400/20 animate-pulse" />
        </div>
        <div>
          <h1 className="text-sm font-bold tracking-tight text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.5)]">
            HYBRID.CLOUD
          </h1>
          <p className="text-[10px] font-mono text-cyan-500 tracking-[0.2em] uppercase mt-1">
            SYS.CTRL.PNL
          </p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 flex flex-col gap-2 px-4 py-8 overflow-y-auto">
        <div className="px-4 pb-2 flex items-center gap-2 text-[10px] font-mono tracking-widest uppercase text-slate-500">
          <Activity className="w-3 h-3" />
          Modules
        </div>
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
              <item.icon className={cn("h-5 w-5", isActive ? "text-cyan-400" : "text-slate-400 group-hover:text-cyan-400")} />
              <span className="font-mono tracking-wide">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Status Footer */}
      <div className="p-6 border-t border-white/5 bg-black/20">
        <div className="flex items-center gap-3 text-xs font-mono text-slate-400">
          <div className="relative flex h-8 w-8 items-center justify-center rounded-full bg-emerald-500/10 border border-emerald-500/30">
            <Shield className="h-4 w-4 text-emerald-400" />
            <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-emerald-500 animate-pulse shadow-[0_0_10px_rgba(16,185,129,0.8)]" />
          </div>
          <div className="flex flex-col">
            <span className="text-emerald-400 tracking-wider">VPN SECURE</span>
            <span className="text-[10px] text-slate-500">ap-south-1 • Node 01</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
