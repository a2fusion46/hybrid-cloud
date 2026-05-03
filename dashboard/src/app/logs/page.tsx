"use client";

import { useState, useEffect, useRef, useTransition } from "react";
import { ScrollText, Play, Square, Trash2, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getLogGroups, getRecentLogs } from "@/actions/log-actions";
import type { LogEvent } from "@/lib/types";

const LOG_GROUPS = ["/hybrid/burst", "/hybrid/ubuntu", "/hybrid/vpc-flow-logs"];

export default function LogsPage() {
  const [selectedGroup, setSelectedGroup] = useState("/hybrid/burst");
  const [logs, setLogs] = useState<LogEvent[]>([]);
  const [streaming, setStreaming] = useState(false);
  const [isPending, startTransition] = useTransition();
  const logEndRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  // Load initial logs
  const loadLogs = () => {
    startTransition(async () => {
      const data = await getRecentLogs(selectedGroup, 50);
      setLogs(data);
    });
  };

  // SSE streaming
  const startStream = () => {
    if (eventSourceRef.current) eventSourceRef.current.close();

    const es = new EventSource(`/api/logs/stream?logGroup=${encodeURIComponent(selectedGroup)}`);
    eventSourceRef.current = es;
    setStreaming(true);

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === "log") {
          setLogs((prev) => [...prev.slice(-200), {
            timestamp: data.timestamp,
            message: data.message,
            logStream: data.logStream,
          }]);
        }
      } catch { /* ignore parse errors */ }
    };

    es.onerror = () => {
      es.close();
      setStreaming(false);
    };
  };

  const stopStream = () => {
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    setStreaming(false);
  };

  useEffect(() => {
    loadLogs();
    return () => stopStream();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedGroup]);

  // Auto-scroll
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const formatTimestamp = (ts: number) =>
    new Date(ts).toLocaleTimeString("en-US", {
      hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit",
    });

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">
          CloudWatch Logs
        </h1>
        <p className="text-slate-600 mt-2">
          Tail logs in real-time via Server-Sent Events
        </p>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex gap-1 p-1 rounded-md bg-slate-100 border border-slate-200">
          {LOG_GROUPS.map((group) => (
            <button
              key={group}
              onClick={() => { stopStream(); setSelectedGroup(group); }}
              className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
                selectedGroup === group
                  ? "bg-blue-100 text-blue-700 font-semibold"
                  : "text-slate-600 hover:text-slate-900 hover:bg-white"
              }`}
            >
              {group}
            </button>
          ))}
        </div>

        <div className="flex gap-2 ml-auto">
          {streaming ? (
            <Button variant="destructive" size="sm" onClick={stopStream}>
              <Square className="h-3 w-3 mr-1" /> Stop
            </Button>
          ) : (
            <Button variant="success" size="sm" onClick={startStream}>
              <Play className="h-3 w-3 mr-1" /> Stream Live
            </Button>
          )}
          <Button variant="outline" size="sm" onClick={loadLogs} disabled={isPending}>
            {isPending ? <Loader2 className="h-3 w-3 animate-spin" /> : "Refresh"}
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setLogs([])}>
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Status bar */}
      <div className="flex items-center gap-3 text-xs text-slate-600">
        <Badge variant={streaming ? "success" : "outline"}>
          <span className={`mr-1 h-1.5 w-1.5 rounded-full inline-block ${
            streaming ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
          }`} />
          {streaming ? "Live" : "Paused"}
        </Badge>
        <span>{logs.length} events</span>
        <span>·</span>
        <span>{selectedGroup}</span>
      </div>

      {/* Log Output */}
      <Card className="p-0 overflow-hidden">
        <div className="h-[600px] overflow-y-auto bg-slate-900 font-mono text-xs leading-6 text-slate-100">
          {logs.length === 0 ? (
            <div className="flex items-center justify-center h-full text-slate-400">
              <div className="text-center">
                <ScrollText className="h-10 w-10 mx-auto mb-3 opacity-30" />
                <p>No log events. Click &quot;Stream Live&quot; or &quot;Refresh&quot;.</p>
              </div>
            </div>
          ) : (
            <div className="p-4 space-y-0.5">
              {logs.map((log, i) => (
                <div key={`${log.timestamp}-${i}`} className="log-line flex gap-3 py-0.5 hover:bg-white/[0.03] px-2 rounded">
                  <span className="text-blue-400/70 shrink-0 select-none">
                    {formatTimestamp(log.timestamp)}
                  </span>
                  <span className="text-purple-400/50 shrink-0 select-none truncate max-w-[140px]">
                    {log.logStream}
                  </span>
                  <span className="text-gray-300 break-all">{log.message}</span>
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
