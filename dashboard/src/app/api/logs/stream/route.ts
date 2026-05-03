import { NextRequest } from "next/server";
import {
  DescribeLogStreamsCommand,
  GetLogEventsCommand,
} from "@aws-sdk/client-cloudwatch-logs";
import { cwLogsClient } from "@/lib/aws/clients";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const logGroup = req.nextUrl.searchParams.get("logGroup") || "/hybrid/burst";

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      let lastTimestamp = Date.now() - 60_000; // Start from 1 min ago

      const sendEvent = (data: object) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(data)}\n\n`)
        );
      };

      sendEvent({
        type: "connected",
        logGroup,
        timestamp: new Date().toISOString(),
      });

      const poll = async () => {
        try {
          // Get latest stream
          const streamsRes = await cwLogsClient.send(
            new DescribeLogStreamsCommand({
              logGroupName: logGroup,
              orderBy: "LastEventTime",
              descending: true,
              limit: 1,
            })
          );

          const streamName = streamsRes.logStreams?.[0]?.logStreamName;
          if (!streamName) {
            sendEvent({ type: "info", message: "No log streams found" });
            return;
          }

          const eventsRes = await cwLogsClient.send(
            new GetLogEventsCommand({
              logGroupName: logGroup,
              logStreamName: streamName,
              startTime: lastTimestamp + 1,
              startFromHead: false,
              limit: 20,
            })
          );

          for (const event of eventsRes.events || []) {
            sendEvent({
              type: "log",
              timestamp: event.timestamp,
              message: event.message,
              logStream: streamName,
            });
            if (event.timestamp && event.timestamp > lastTimestamp) {
              lastTimestamp = event.timestamp;
            }
          }
        } catch (error: any) {
          sendEvent({
            type: "error",
            message: error.message || "Failed to fetch logs",
          });
        }
      };

      // Poll every 3 seconds
      const interval = setInterval(poll, 3000);
      await poll(); // Initial fetch

      // Clean up on close
      req.signal.addEventListener("abort", () => {
        clearInterval(interval);
        controller.close();
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}
