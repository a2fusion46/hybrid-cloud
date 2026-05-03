"use client";

import { useState, useTransition } from "react";
import { Zap, Play, Square, Server, AlertTriangle, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getBurstStatus,
  launchBurstInstance,
  terminateBurstInstance,
  triggerStressTest,
} from "@/actions/ec2-actions";
import type { BurstStatus } from "@/lib/types";

const INSTANCE_TYPES = [
  { value: "t3.micro", label: "t3.micro", vcpu: 2, ram: "1 GB", cost: "$0.0104/hr" },
  { value: "t3.small", label: "t3.small", vcpu: 2, ram: "2 GB", cost: "$0.0208/hr" },
  { value: "t3.medium", label: "t3.medium", vcpu: 2, ram: "4 GB", cost: "$0.0416/hr" },
  { value: "t3.large", label: "t3.large", vcpu: 2, ram: "8 GB", cost: "$0.0832/hr" },
  { value: "t3.xlarge", label: "t3.xlarge", vcpu: 4, ram: "16 GB", cost: "$0.1664/hr" },
];

export default function BurstPage() {
  const [selectedType, setSelectedType] = useState("t3.medium");
  const [burstStatus, setBurstStatus] = useState<BurstStatus | null>(null);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  const refreshStatus = () => {
    startTransition(async () => {
      const status = await getBurstStatus();
      setBurstStatus(status);
    });
  };

  const handleLaunch = () => {
    startTransition(async () => {
      setMessage("");
      const result = await launchBurstInstance(selectedType);
      if (result.success) {
        setMessage(`✓ Instance ${result.instanceId} launched`);
      } else {
        setMessage(`✗ Failed: ${result.error}`);
      }
      const status = await getBurstStatus();
      setBurstStatus(status);
    });
  };

  const handleTerminate = (instanceId: string) => {
    startTransition(async () => {
      setMessage("");
      const result = await terminateBurstInstance(instanceId);
      if (result.success) {
        setMessage(`✓ Instance ${instanceId} terminated`);
      } else {
        setMessage(`✗ Failed: ${result.error}`);
      }
      const status = await getBurstStatus();
      setBurstStatus(status);
    });
  };

  const handleStressTest = () => {
    startTransition(async () => {
      setMessage("");
      const result = await triggerStressTest();
      if (result.success) {
        setMessage(`✓ ${result.message}`);
      } else {
        setMessage(`✗ Failed: ${result.error}`);
      }
      const status = await getBurstStatus();
      setBurstStatus(status);
    });
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6 flex items-start justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900">
            Burst Control
          </h1>
          <p className="text-slate-600 mt-2">
            Manually launch or terminate cloud burst EC2 instances
          </p>
        </div>
        <Button 
          variant="destructive" 
          onClick={handleStressTest} 
          disabled={isPending}
          className="flex items-center gap-2 mt-2"
        >
          <Zap className="h-4 w-4" />
          Trigger Stress Test
        </Button>
      </div>

      {message && (
        <div className={`p-4 rounded-lg border text-sm ${
          message.startsWith("✓")
            ? "bg-emerald-50 border-emerald-200 text-emerald-700"
            : "bg-red-50 border-red-200 text-red-700"
        }`}>
          {message}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Launch Panel */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-amber-600" />
              Launch Burst Instance
            </CardTitle>
            <CardDescription className="text-slate-600">
              Select an instance type and launch a new burst EC2 instance
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <label className="text-sm font-medium text-slate-700 mb-2 block">
                Instance Type
              </label>
              <div className="space-y-2">
                {INSTANCE_TYPES.map((type) => (
                  <button
                    key={type.value}
                    onClick={() => setSelectedType(type.value)}
                    className={`w-full flex items-center justify-between p-3 rounded-md border transition-all text-left ${
                      selectedType === type.value
                        ? "border-blue-300 bg-blue-50"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div>
                      <p className="text-sm font-mono font-medium text-slate-900">{type.label}</p>
                      <p className="text-xs text-slate-600">
                        {type.vcpu} vCPU · {type.ram}
                      </p>
                    </div>
                    <span className="text-xs text-slate-600">{type.cost}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
                <p className="text-xs text-amber-400">
                  Burst instances incur AWS charges. They are tagged with{" "}
                  <code className="bg-white/10 px-1 rounded">ManagedBy=cloud-burst-script</code>{" "}
                  for tracking.
                </p>
              </div>
            </div>

            <Button
              onClick={handleLaunch}
              disabled={isPending}
              className="w-full"
              variant="success"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Play className="h-4 w-4 mr-2" />
              )}
              Launch {selectedType}
            </Button>
          </CardContent>
        </Card>

        {/* Active Instances */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Server className="h-5 w-5 text-sky-400" />
                Active Burst Instances
              </CardTitle>
              <Button variant="outline" size="sm" onClick={refreshStatus} disabled={isPending}>
                {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Refresh"}
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {burstStatus === null ? (
              <div className="text-center py-12">
                <Server className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground mb-3">
                  Click Refresh to load burst instances
                </p>
                <Button variant="outline" size="sm" onClick={refreshStatus}>
                  Load Status
                </Button>
              </div>
            ) : burstStatus.instances.length === 0 ? (
              <div className="text-center py-12">
                <Zap className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">
                  No burst instances running
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {burstStatus.instances.map((inst) => (
                  <div
                    key={inst.instanceId}
                    className="flex items-center justify-between p-4 rounded-lg bg-white/[0.03] border border-white/[0.06]"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-mono font-medium">{inst.instanceId}</p>
                        <Badge variant={inst.state === "running" ? "success" : "warning"}>
                          {inst.state}
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {inst.instanceType} · IP: {inst.publicIp} · Launched: {new Date(inst.launchedAt).toLocaleString()}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Trigger: CPU={inst.cpuTrigger}%, RAM={inst.ramTrigger}%
                      </p>
                    </div>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => handleTerminate(inst.instanceId)}
                      disabled={isPending}
                    >
                      <Square className="h-3 w-3 mr-1" />
                      Terminate
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
