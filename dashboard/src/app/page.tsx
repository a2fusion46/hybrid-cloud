"use client";

import { useEffect, useState } from "react";
import {
  Cpu,
  MemoryStick,
  HardDrive,
  Clock,
  Shield,
  Zap,
  Activity,
  Server,
  Cloud,
  Network,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getSystemMetrics } from "@/actions/settings-actions";
import { getVPNStatus, getBurstStatus } from "@/actions/ec2-actions";
import { formatUptime } from "@/lib/utils";
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, BarChart, Bar, Legend
} from 'recharts';

export default function DashboardPage() {
  const [metrics, setMetrics] = useState({ cpu: 0, ram: 0, ramUsedGb: 0, ramTotalGb: 0, diskPercent: 0, diskUsedGb: 0, diskTotalGb: 0, uptime: 0 });
  const [vpn, setVpn] = useState({ tunnel1: "down", tunnel2: "down", tunnel1Ip: "", tunnel2Ip: "", lastHandshake: "" });
  const [burst, setBurst] = useState<{active: boolean, instances: any[]}>({ active: false, instances: [] });
  const [loading, setLoading] = useState(true);

  // Mock performance history for chart
  const [perfData, setPerfData] = useState(Array.from({length: 20}, (_, i) => ({ time: i, cpu: 10 + Math.random() * 20 })));

  useEffect(() => {
    async function fetchData() {
      try {
        const [m, v, b] = await Promise.all([
          getSystemMetrics(),
          getVPNStatus(),
          getBurstStatus(),
        ]);
        setMetrics(m);
        setVpn(v);
        setBurst(b);
        setLoading(false);
        
        setPerfData(prev => {
          const newData = [...prev.slice(1), { time: prev[prev.length - 1].time + 1, cpu: m.cpu }];
          return newData;
        });
      } catch (err) {
        console.error("Failed to fetch metrics", err);
        setLoading(false);
      }
    }

    fetchData();
    const interval = setInterval(fetchData, 5000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return <div className="h-[80vh] w-full flex flex-col items-center justify-center text-cyan-400 font-mono">
      <Activity className="w-12 h-12 mb-4 animate-pulse" />
      <div className="animate-pulse tracking-widest text-sm">INITIALIZING SYS.CTRL...</div>
    </div>;
  }

  // Chart Data
  const resourceData = [
    { name: 'Compute', value: 45 },
    { name: 'Storage', value: 30 },
    { name: 'Network', value: 25 },
  ];
  const COLORS = ['#06b6d4', '#b026ff', '#3b82f6'];

  const costData = [
    { name: 'Week 1', aws: 400, local: 100 },
    { name: 'Week 2', aws: 300, local: 100 },
    { name: 'Week 3', aws: 550, local: 100 },
    { name: 'Week 4', aws: burst.active ? 800 : 200, local: 100 },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between pb-6 border-b border-white/5 gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tighter text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.3)] flex items-center gap-3">
            <Activity className="h-8 w-8 text-cyan-400 animate-pulse" />
            SYSTEM.OVERVIEW
          </h1>
          <p className="text-slate-400 mt-1 font-mono text-xs uppercase tracking-widest">
            Real-time hybrid infrastructure telemetry
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="px-4 py-2 rounded-lg bg-dark-panel border border-cyan-500/30 flex items-center gap-3 shadow-[0_0_15px_rgba(6,182,212,0.15)]">
             <div className="h-2 w-2 rounded-full bg-cyan-400 animate-pulse shadow-[0_0_8px_rgba(6,182,212,0.8)]" />
             <span className="text-xs font-mono text-cyan-400 tracking-wider">LIVE SYNC</span>
          </div>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="glass-card p-6 group">
          <div className="flex justify-between items-start mb-4">
            <div className="p-2 rounded-lg bg-cyan-500/10 border border-cyan-500/20 group-hover:border-cyan-500/50 transition-colors">
              <Cpu className="h-5 w-5 text-cyan-400" />
            </div>
            <span className="text-2xl font-bold text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.5)] font-mono">{metrics.cpu}%</span>
          </div>
          <div className="text-xs font-mono text-slate-400 uppercase tracking-widest mb-3">Core Usage</div>
          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-cyan-400 shadow-[0_0_10px_rgba(6,182,212,0.8)] transition-all duration-500" style={{ width: `${metrics.cpu}%` }} />
          </div>
        </div>

        <div className="glass-card p-6 group">
          <div className="flex justify-between items-start mb-4">
            <div className="p-2 rounded-lg bg-purple-500/10 border border-purple-500/20 group-hover:border-purple-500/50 transition-colors">
              <MemoryStick className="h-5 w-5 text-purple-400" />
            </div>
            <span className="text-2xl font-bold text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.5)] font-mono">{metrics.ram}%</span>
          </div>
          <div className="flex justify-between text-xs font-mono text-slate-400 uppercase tracking-widest mb-3">
            <span>Memory</span>
            <span>{metrics.ramUsedGb} / {metrics.ramTotalGb} GB</span>
          </div>
          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-purple-500 shadow-[0_0_10px_rgba(168,85,247,0.8)] transition-all duration-500" style={{ width: `${metrics.ram}%` }} />
          </div>
        </div>

        <div className="glass-card p-6 group">
          <div className="flex justify-between items-start mb-4">
            <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/20 group-hover:border-blue-500/50 transition-colors">
              <HardDrive className="h-5 w-5 text-blue-400" />
            </div>
            <span className="text-2xl font-bold text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.5)] font-mono">{metrics.diskPercent}%</span>
          </div>
          <div className="flex justify-between text-xs font-mono text-slate-400 uppercase tracking-widest mb-3">
            <span>Storage</span>
            <span>{metrics.diskUsedGb} / {metrics.diskTotalGb} GB</span>
          </div>
          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full bg-blue-500 shadow-[0_0_10px_rgba(59,130,246,0.8)] transition-all duration-500" style={{ width: `${metrics.diskPercent}%` }} />
          </div>
        </div>

        <div className="glass-card p-6 group flex flex-col justify-between">
          <div className="flex justify-between items-start mb-4">
            <div className="p-2 rounded-lg bg-emerald-500/10 border border-emerald-500/20 group-hover:border-emerald-500/50 transition-colors">
              <Clock className="h-5 w-5 text-emerald-400" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.5)] font-mono mb-1">{formatUptime(metrics.uptime)}</div>
            <div className="text-xs font-mono text-slate-400 uppercase tracking-widest">System Uptime</div>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="glass-card p-6 lg:col-span-2">
          <h2 className="text-sm font-mono text-slate-300 uppercase tracking-widest mb-6 flex items-center gap-2">
            <Activity className="h-4 w-4 text-cyan-400" />
            CPU Performance Stream
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={perfData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorCpu" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.3}/>
                    <stop offset="95%" stopColor="#06b6d4" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="time" hide />
                <YAxis stroke="rgba(255,255,255,0.2)" fontSize={10} tickFormatter={(val) => `${val}%`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(10, 10, 15, 0.9)', border: '1px solid rgba(6,182,212,0.3)', borderRadius: '8px' }}
                  itemStyle={{ color: '#06b6d4' }}
                />
                <Area type="monotone" dataKey="cpu" stroke="#06b6d4" strokeWidth={2} fillOpacity={1} fill="url(#colorCpu)" isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-card p-6">
          <h2 className="text-sm font-mono text-slate-300 uppercase tracking-widest mb-6 flex items-center gap-2">
            <Network className="h-4 w-4 text-purple-400" />
            Resource Distribution
          </h2>
          <div className="h-64 flex items-center justify-center">
             <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={resourceData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={80}
                  paddingAngle={5}
                  dataKey="value"
                  stroke="none"
                >
                  {resourceData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: 'rgba(10, 10, 15, 0.9)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px' }} />
                <Legend verticalAlign="bottom" height={36} iconType="circle" wrapperStyle={{ fontSize: '10px', fontFamily: 'monospace' }}/>
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Control Center Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Cloud Burst Panel */}
        <div className={`glass-card p-6 glow-border transition-all duration-500 ${burst.active ? 'border-amber-500/50 shadow-[0_0_30px_rgba(245,158,11,0.2)]' : ''}`}>
          <div className="flex items-center justify-between mb-6">
             <h2 className="text-sm font-mono text-slate-300 uppercase tracking-widest flex items-center gap-2">
              <Zap className={`h-4 w-4 ${burst.active ? "text-amber-400 animate-pulse" : "text-slate-400"}`} />
              Auto-Scaling Engine
            </h2>
            <div className={`px-3 py-1 text-xs font-mono rounded-full border ${burst.active ? 'bg-amber-500/10 text-amber-400 border-amber-500/30' : 'bg-slate-800/50 text-slate-400 border-slate-700'}`}>
              {burst.active ? 'BURST ACTIVE' : 'STANDBY'}
            </div>
          </div>
          
          <div className="space-y-4">
            {burst.instances && burst.instances.length > 0 ? (
               burst.instances.map((inst: any, i: number) => (
                <div key={i} className="p-4 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="h-8 w-8 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center">
                      <Cloud className="h-4 w-4 text-amber-400" />
                    </div>
                    <div>
                      <div className="text-sm font-mono text-white">{inst.instanceId}</div>
                      <div className="text-xs font-mono text-slate-500 mt-1">{inst.instanceType} • {inst.publicIp}</div>
                    </div>
                  </div>
                  <div className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_rgba(16,185,129,0.8)]" />
                </div>
               ))
            ) : (
              <div className="p-8 rounded-xl bg-black/20 border border-white/5 border-dashed flex flex-col items-center justify-center text-center">
                <Server className="h-8 w-8 text-slate-600 mb-3" />
                <p className="text-sm font-mono text-slate-400">All workloads running locally.</p>
                <p className="text-xs font-mono text-slate-500 mt-1">Thresholds normal. No AWS instances provisioned.</p>
              </div>
            )}
          </div>
        </div>

        {/* Cost Comparison Chart */}
        <div className="glass-card p-6">
           <h2 className="text-sm font-mono text-slate-300 uppercase tracking-widest mb-6 flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-400" />
            Monthly Cost Projection
          </h2>
          <div className="h-64">
             <ResponsiveContainer width="100%" height="100%">
              <BarChart data={costData} margin={{ top: 0, right: 0, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="name" stroke="rgba(255,255,255,0.2)" fontSize={10} />
                <YAxis stroke="rgba(255,255,255,0.2)" fontSize={10} tickFormatter={(val) => `$${val}`} />
                <Tooltip 
                  contentStyle={{ backgroundColor: 'rgba(10, 10, 15, 0.9)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px' }}
                  cursor={{fill: 'rgba(255,255,255,0.05)'}}
                />
                <Legend wrapperStyle={{ fontSize: '10px', fontFamily: 'monospace' }} />
                <Bar dataKey="aws" name="AWS Burst Cost" stackId="a" fill="#06b6d4" radius={[0, 0, 4, 4]} />
                <Bar dataKey="local" name="On-Prem Cost" stackId="a" fill="#b026ff" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
