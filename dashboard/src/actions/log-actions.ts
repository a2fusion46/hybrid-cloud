"use server";

import {
  DescribeLogGroupsCommand,
  DescribeLogStreamsCommand,
  GetLogEventsCommand,
} from "@aws-sdk/client-cloudwatch-logs";
import { cwLogsClient } from "@/lib/aws/clients";
import type { LogEvent } from "@/lib/types";

export async function getLogGroups(): Promise<string[]> {
  try {
    const cmd = new DescribeLogGroupsCommand({
      logGroupNamePrefix: "/hybrid",
    });
    const res = await cwLogsClient.send(cmd);
    return (res.logGroups || []).map((g) => g.logGroupName || "");
  } catch (error) {
    console.error("getLogGroups error:", error);
    return ["/hybrid/burst", "/hybrid/ubuntu", "/hybrid/vpc-flow-logs"];
  }
}

export async function getRecentLogs(
  logGroup: string,
  limit: number = 50
): Promise<LogEvent[]> {
  try {
    // Get latest log stream
    const streamsCmd = new DescribeLogStreamsCommand({
      logGroupName: logGroup,
      orderBy: "LastEventTime",
      descending: true,
      limit: 3,
    });
    const streamsRes = await cwLogsClient.send(streamsCmd);
    const streams = streamsRes.logStreams || [];

    if (streams.length === 0) return [];

    const events: LogEvent[] = [];

    for (const stream of streams.slice(0, 2)) {
      const eventsCmd = new GetLogEventsCommand({
        logGroupName: logGroup,
        logStreamName: stream.logStreamName!,
        limit,
        startFromHead: false,
      });
      const eventsRes = await cwLogsClient.send(eventsCmd);

      for (const event of eventsRes.events || []) {
        events.push({
          timestamp: event.timestamp || 0,
          message: event.message || "",
          logStream: stream.logStreamName || "",
        });
      }
    }

    return events.sort((a, b) => b.timestamp - a.timestamp).slice(0, limit);
  } catch (error) {
    console.error("getRecentLogs error:", error);
    return [];
  }
}
