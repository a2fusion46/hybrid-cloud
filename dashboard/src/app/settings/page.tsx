"use client";

import { useState, useTransition } from "react";
import {
  Settings,
  Eye,
  EyeOff,
  RefreshCw,
  CheckCircle,
  XCircle,
  Loader2,
  Clock,
  Shield,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getEnvConfig, testConnectivity } from "@/actions/settings-actions";
import type { EnvConfig, ConnectivityResult } from "@/lib/types";

export default function SettingsPage() {
  const [envVars, setEnvVars] = useState<EnvConfig[]>([]);
  const [showSecrets, setShowSecrets] = useState(false);
  const [connectivity, setConnectivity] = useState<ConnectivityResult[]>([]);
  const [isPending, startTransition] = useTransition();
  const [loaded, setLoaded] = useState(false);

  const loadConfig = () => {
    startTransition(async () => {
      const config = await getEnvConfig();
      setEnvVars(config);
      setLoaded(true);
    });
  };

  const runConnectivityTest = () => {
    startTransition(async () => {
      setConnectivity([]);
      const results = await testConnectivity();
      setConnectivity(results);
    });
  };

  // Group env vars by category
  const grouped = envVars.reduce<Record<string, EnvConfig[]>>((acc, v) => {
    (acc[v.category] = acc[v.category] || []).push(v);
    return acc;
  }, {});

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">
          Settings
        </h1>
        <p className="text-slate-600 mt-2">
          Environment configuration and connectivity diagnostics
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Environment Variables */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-5 w-5 text-blue-600" />
                Environment Configuration
              </CardTitle>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowSecrets(!showSecrets)}
                >
                  {showSecrets ? <EyeOff className="h-3.5 w-3.5 mr-1" /> : <Eye className="h-3.5 w-3.5 mr-1" />}
                  {showSecrets ? "Hide" : "Reveal"}
                </Button>
                <Button variant="outline" size="sm" onClick={loadConfig} disabled={isPending}>
                  {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                </Button>
              </div>
            </div>
            <CardDescription className="text-slate-600">
              Values loaded from <code className="bg-slate-100 px-1.5 py-0.5 rounded text-xs text-slate-700">.env.local</code> — sensitive values are masked
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!loaded ? (
              <div className="text-center py-12">
                <Shield className="h-10 w-10 text-slate-300 mx-auto mb-3" />
                <p className="text-sm text-slate-600 mb-3">
                  Environment variables are loaded on demand for security
                </p>
                <Button variant="outline" size="sm" onClick={loadConfig}>
                  Load Configuration
                </Button>
              </div>
            ) : (
              <div className="space-y-6">
                {Object.entries(grouped).map(([category, vars]) => (
                  <div key={category}>
                    <h3 className="text-xs font-semibold tracking-widest uppercase text-muted-foreground/60 mb-2">
                      {category}
                    </h3>
                    <div className="space-y-1">
                      {vars.map((v) => (
                        <div
                          key={v.key}
                          className="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-white/[0.03] group"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-mono text-muted-foreground">{v.key}</span>
                            {v.sensitive && (
                              <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                                sensitive
                              </Badge>
                            )}
                          </div>
                          <span className="text-sm font-mono text-right max-w-[300px] truncate">
                            {showSecrets ? v.value : v.masked}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Connectivity Test */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-emerald-400" />
              Connectivity Test
            </CardTitle>
            <CardDescription>
              Verify connections to all AWS services
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Button
              onClick={runConnectivityTest}
              disabled={isPending}
              className="w-full"
              variant="outline"
            >
              {isPending ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-2" />
              )}
              Run All Tests
            </Button>

            {connectivity.length > 0 && (
              <div className="space-y-2">
                {connectivity.map((result) => (
                  <div
                    key={result.service}
                    className="flex items-center justify-between p-3 rounded-lg bg-white/[0.03]"
                  >
                    <div className="flex items-center gap-2">
                      {result.status === "ok" ? (
                        <CheckCircle className="h-4 w-4 text-emerald-400" />
                      ) : (
                        <XCircle className="h-4 w-4 text-red-400" />
                      )}
                      <div>
                        <p className="text-sm font-medium">{result.service}</p>
                        <p className="text-xs text-muted-foreground truncate max-w-[180px]">
                          {result.message}
                        </p>
                      </div>
                    </div>
                    <div className="text-right">
                      <Badge variant={result.status === "ok" ? "success" : "destructive"}>
                        {result.status}
                      </Badge>
                      {result.latencyMs > 0 && (
                        <p className="text-[10px] text-muted-foreground mt-1 flex items-center gap-0.5 justify-end">
                          <Clock className="h-2.5 w-2.5" />
                          {result.latencyMs}ms
                        </p>
                      )}
                    </div>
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
