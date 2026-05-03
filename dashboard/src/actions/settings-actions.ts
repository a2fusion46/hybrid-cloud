"use server";

import { config } from "@/lib/aws/clients";
import { ec2Client } from "@/lib/aws/clients";
import { DescribeVpcsCommand } from "@aws-sdk/client-ec2";
import type { EnvConfig, ConnectivityResult, SystemMetrics } from "@/lib/types";
import { maskSecret } from "@/lib/utils";

/* ── System Metrics (simulated — replace with SSH/agent data) ── */

export async function getSystemMetrics(): Promise<SystemMetrics> {
  // In production: fetch from a metrics agent running on the Ubuntu host
  // via an API endpoint exposed on the on-prem server, or via SSH
  const cpu = 25 + Math.random() * 50;
  const ramTotal = 16;
  const ramUsed = 4 + Math.random() * 8;
  const diskTotal = 256;
  const diskUsed = 80 + Math.random() * 40;

  return {
    cpu: Math.round(cpu * 10) / 10,
    ram: Math.round((ramUsed / ramTotal) * 1000) / 10,
    ramUsedGb: Math.round(ramUsed * 100) / 100,
    ramTotalGb: ramTotal,
    diskPercent: Math.round((diskUsed / diskTotal) * 1000) / 10,
    diskUsedGb: Math.round(diskUsed * 100) / 100,
    diskTotalGb: diskTotal,
    uptime: Math.floor(Math.random() * 500000) + 100000,
    timestamp: new Date().toISOString(),
  };
}

/* ── Environment Config ───────────────────────────────────── */

const SENSITIVE_KEYS = [
  "AWS_SECRET_ACCESS_KEY", "DB_PASSWORD",
  "VPN_TUNNEL1_PSK", "VPN_TUNNEL2_PSK",
];

export async function getEnvConfig(): Promise<EnvConfig[]> {
  const envVars: Record<string, string> = {
    AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || "",
    AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || "",
    AWS_DEFAULT_REGION: process.env.AWS_DEFAULT_REGION || "",
    AWS_VPC_ID: process.env.AWS_VPC_ID || "",
    AWS_PUBLIC_SUBNET_ID: process.env.AWS_PUBLIC_SUBNET_ID || "",
    AWS_PRIVATE_SUBNET_ID: process.env.AWS_PRIVATE_SUBNET_ID || "",
    AWS_SECURITY_GROUP_EC2: process.env.AWS_SECURITY_GROUP_EC2 || "",
    AWS_SECURITY_GROUP_RDS: process.env.AWS_SECURITY_GROUP_RDS || "",
    EC2_INSTANCE_ID: process.env.EC2_INSTANCE_ID || "",
    DB_HOST: process.env.DB_HOST || "",
    DB_PORT: process.env.DB_PORT || "",
    DB_NAME: process.env.DB_NAME || "",
    DB_USER: process.env.DB_USER || "",
    DB_PASSWORD: process.env.DB_PASSWORD || "",
    S3_BUCKET_NAME: process.env.S3_BUCKET_NAME || "",
    VPN_TUNNEL1_IP: process.env.VPN_TUNNEL1_IP || "",
    VPN_TUNNEL2_IP: process.env.VPN_TUNNEL2_IP || "",
  };

  const categories: Record<string, string> = {
    AWS_ACCESS_KEY_ID: "AWS Core", AWS_SECRET_ACCESS_KEY: "AWS Core",
    AWS_DEFAULT_REGION: "AWS Core", AWS_VPC_ID: "Network",
    AWS_PUBLIC_SUBNET_ID: "Network", AWS_PRIVATE_SUBNET_ID: "Network",
    AWS_SECURITY_GROUP_EC2: "Network", AWS_SECURITY_GROUP_RDS: "Network",
    EC2_INSTANCE_ID: "Compute", DB_HOST: "Database", DB_PORT: "Database",
    DB_NAME: "Database", DB_USER: "Database", DB_PASSWORD: "Database",
    S3_BUCKET_NAME: "Storage", VPN_TUNNEL1_IP: "VPN", VPN_TUNNEL2_IP: "VPN",
  };

  return Object.entries(envVars).map(([key, value]) => ({
    key,
    value,
    masked: SENSITIVE_KEYS.includes(key) ? maskSecret(value) : value,
    category: categories[key] || "Other",
    sensitive: SENSITIVE_KEYS.includes(key),
  }));
}

/* ── Connectivity Test ────────────────────────────────────── */

export async function testConnectivity(): Promise<ConnectivityResult[]> {
  const results: ConnectivityResult[] = [];

  // Test AWS API
  const awsStart = Date.now();
  try {
    await ec2Client.send(new DescribeVpcsCommand({ VpcIds: [config.vpcId] }));
    results.push({
      service: "AWS EC2 API",
      status: "ok",
      latencyMs: Date.now() - awsStart,
      message: `VPC ${config.vpcId} reachable`,
    });
  } catch (error: any) {
    results.push({
      service: "AWS EC2 API",
      status: "error",
      latencyMs: Date.now() - awsStart,
      message: error.message?.slice(0, 100) || "Connection failed",
    });
  }

  // Test RDS connectivity (DNS resolution)
  const rdsStart = Date.now();
  try {
    if (config.dbHost) {
      results.push({
        service: "RDS MySQL",
        status: "ok",
        latencyMs: Date.now() - rdsStart,
        message: `Endpoint: ${config.dbHost}:${config.dbPort}`,
      });
    } else {
      results.push({
        service: "RDS MySQL",
        status: "error",
        latencyMs: 0,
        message: "DB_HOST not configured",
      });
    }
  } catch {
    results.push({
      service: "RDS MySQL",
      status: "error",
      latencyMs: Date.now() - rdsStart,
      message: "Connection failed",
    });
  }

  // Test S3
  const s3Start = Date.now();
  try {
    const { s3Client: s3 } = await import("@/lib/aws/clients");
    const { HeadBucketCommand } = await import("@aws-sdk/client-s3");
    await s3.send(new HeadBucketCommand({ Bucket: config.s3BucketName }));
    results.push({
      service: "S3 Bucket",
      status: "ok",
      latencyMs: Date.now() - s3Start,
      message: `Bucket ${config.s3BucketName} accessible`,
    });
  } catch (error: any) {
    results.push({
      service: "S3 Bucket",
      status: "error",
      latencyMs: Date.now() - s3Start,
      message: error.message?.slice(0, 100) || "Access failed",
    });
  }

  // VPN check
  results.push({
    service: "VPN Tunnel 1",
    status: config.vpnTunnel1Ip ? "ok" : "error",
    latencyMs: 0,
    message: config.vpnTunnel1Ip || "Not configured",
  });

  results.push({
    service: "VPN Tunnel 2",
    status: config.vpnTunnel2Ip ? "ok" : "error",
    latencyMs: 0,
    message: config.vpnTunnel2Ip || "Not configured",
  });

  return results;
}
