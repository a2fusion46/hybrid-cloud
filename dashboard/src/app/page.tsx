import { Suspense } from "react";
import {
  Activity,
  Cpu,
  MemoryStick,
  HardDrive,
  Clock,
  Shield,
  Zap,
  ArrowUpRight,
  ArrowDownRight,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getSystemMetrics } from "@/actions/settings-actions";
import { getVPNStatus, getBurstStatus } from "@/actions/ec2-actions";
import { formatUptime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const revalidate = 30;

export default async function DashboardPage() {
  const [metrics, vpn, burst] = await Promise.all([
    getSystemMetrics(),
    getVPNStatus(),
    getBurstStatus(),
  ]);

  const cpuColor =
    metrics.cpu > 75 ? "text-red-600" : metrics.cpu > 50 ? "text-amber-600" : "text-emerald-600";
  const ramColor =
    metrics.ram > 80 ? "text-red-600" : metrics.ram > 60 ? "text-amber-600" : "text-emerald-600";
  const diskColor =
    metrics.diskPercent > 85 ? "text-red-600" : metrics.diskPercent > 70 ? "text-amber-600" : "text-emerald-600";

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">
          Dashboard
        </h1>
        <p className="text-slate-600 mt-2">
          Real-time overview of your hybrid cloud infrastructure
        </p>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* CPU */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <Cpu className="h-4 w-4" />
                CPU Usage
              </div>
              {metrics.cpu > 75 ? (
                <ArrowUpRight className="h-4 w-4 text-red-600" />
              ) : (
                <ArrowDownRight className="h-4 w-4 text-emerald-600" />
              )}
            </div>
            <p className={`text-3xl font-bold tracking-tight ${cpuColor}`}>
              {metrics.cpu}%
            </p>
            <div className="mt-4 h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-1000 ${
                  metrics.cpu > 75 ? "bg-red-500" : metrics.cpu > 50 ? "bg-amber-500" : "bg-emerald-500"
                }`}
                style={{ width: `${metrics.cpu}%` }}
              />
            </div>
          </CardContent>
        </Card>

        {/* RAM */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <MemoryStick className="h-4 w-4" />
                Memory
              </div>
              <span className="text-xs text-slate-600">
                {metrics.ramUsedGb}/{metrics.ramTotalGb} GB
              </span>
            </div>
            <p className={`text-3xl font-bold tracking-tight ${ramColor}`}>
              {metrics.ram}%
            </p>
            <div className="mt-4 h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-1000 ${
                  metrics.ram > 80 ? "bg-red-500" : metrics.ram > 60 ? "bg-amber-500" : "bg-emerald-500"
                }`}
                style={{ width: `${metrics.ram}%` }}
              />
            </div>
          </CardContent>
        </Card>

        {/* Disk */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <HardDrive className="h-4 w-4" />
                Disk
              </div>
              <span className="text-xs text-slate-600">
                {metrics.diskUsedGb}/{metrics.diskTotalGb} GB
              </span>
            </div>
            <p className={`text-3xl font-bold tracking-tight ${diskColor}`}>
              {metrics.diskPercent}%
            </p>
            <div className="mt-4 h-2 rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-1000 ${
                  metrics.diskPercent > 85 ? "bg-red-500" : metrics.diskPercent > 70 ? "bg-amber-500" : "bg-emerald-500"
                }`}
                style={{ width: `${metrics.diskPercent}%` }}
              />
            </div>
          </CardContent>
        </Card>

        {/* Uptime */}
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-2 text-sm text-slate-600 mb-4">
              <Clock className="h-4 w-4" />
              Uptime
            </div>
            <p className="text-3xl font-bold tracking-tight text-blue-600">
              {formatUptime(metrics.uptime)}
            </p>
            <p className="text-xs text-slate-600 mt-3">
              Ubuntu 22.04 LTS
            </p>
          </CardContent>
        </Card>
      </div>

      {/* VPN + Burst Status Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* VPN Status */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-blue-600" />
              VPN Tunnel Status
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-3">
                {vpn.tunnel1 === "up" ? (
                  <Wifi className="h-5 w-5 text-emerald-600" />
                ) : (
                  <WifiOff className="h-5 w-5 text-red-600" />
                )}
                <div>
                  <p className="text-sm font-medium text-slate-900">Tunnel 1 (Primary)</p>
                  <p className="text-xs text-slate-600">{vpn.tunnel1Ip}</p>
                </div>
              </div>
              <Badge variant={vpn.tunnel1 === "up" ? "success" : "destructive"}>
                <span className={`mr-1 h-1.5 w-1.5 rounded-full inline-block ${
                  vpn.tunnel1 === "up" ? "bg-emerald-500 animate-pulse" : "bg-red-500"
                }`} />
                {vpn.tunnel1.toUpperCase()}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-4 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-3">
                {vpn.tunnel2 === "up" ? (
                  <Wifi className="h-5 w-5 text-emerald-600" />
                ) : (
                  <WifiOff className="h-5 w-5 text-red-600" />
                )}
                <div>
                  <p className="text-sm font-medium text-slate-900">Tunnel 2 (Failover)</p>
                  <p className="text-xs text-slate-600">{vpn.tunnel2Ip}</p>
                </div>
              </div>
              <Badge variant={vpn.tunnel2 === "up" ? "success" : "destructive"}>
                <span className={`mr-1 h-1.5 w-1.5 rounded-full inline-block ${
                  vpn.tunnel2 === "up" ? "bg-emerald-500 animate-pulse" : "bg-red-500"
                }`} />
                {vpn.tunnel2.toUpperCase()}
              </Badge>
            </div>
            <p className="text-xs text-slate-600">
              Last handshake: {vpn.lastHandshake}
            </p>
          </CardContent>
        </Card>

        {/* Burst Status */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className={`h-5 w-5 ${burst.active ? "text-amber-600" : "text-slate-600"}`} />
              Cloud Burst Status
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex items-center gap-4 mb-4">
              <Badge variant={burst.active ? "warning" : "success"}>
                {burst.active ? "⚡ BURSTING" : "✓ Normal"}
              </Badge>
              <span className="text-sm text-slate-600">
                {burst.instances.length} active instance(s)
              </span>
            </div>
            {burst.instances.length > 0 ? (
              <div className="space-y-2">
                {burst.instances.map((inst) => (
                  <div
                    key={inst.instanceId}
                    className="flex items-center justify-between p-4 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    <div>
                      <p className="text-sm font-mono text-slate-900">{inst.instanceId}</p>
                      <p className="text-xs text-slate-600">
                        {inst.instanceType} · {inst.publicIp}
                      </p>
                    </div>
                    <Badge variant="info">{inst.state}</Badge>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                No burst instances running. System resources are within thresholds.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
