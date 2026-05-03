"use server";

import {
  DescribeInstancesCommand,
  DescribeVpnConnectionsCommand,
  RunInstancesCommand,
  TerminateInstancesCommand,
  type Instance,
} from "@aws-sdk/client-ec2";
import { ec2Client, config } from "@/lib/aws/clients";
import type { EC2Instance, BurstInstance, BurstStatus, VPNStatus } from "@/lib/types";

/* ── EC2 Inventory ────────────────────────────────────────── */

export async function getEC2Instances(): Promise<EC2Instance[]> {
  try {
    const cmd = new DescribeInstancesCommand({
      Filters: [{ Name: "vpc-id", Values: [config.vpcId] }],
    });
    const res = await ec2Client.send(cmd);
    const instances: EC2Instance[] = [];

    for (const reservation of res.Reservations || []) {
      for (const inst of reservation.Instances || []) {
        instances.push(mapEC2Instance(inst));
      }
    }
    return instances;
  } catch (error) {
    console.error("getEC2Instances error:", error);
    return [];
  }
}

function mapEC2Instance(inst: Instance): EC2Instance {
  const nameTag = inst.Tags?.find((t) => t.Key === "Name");
  return {
    instanceId: inst.InstanceId || "",
    name: nameTag?.Value || "Unnamed",
    type: inst.InstanceType || "",
    state: inst.State?.Name || "unknown",
    publicIp: inst.PublicIpAddress || "—",
    privateIp: inst.PrivateIpAddress || "—",
    az: inst.Placement?.AvailabilityZone || "",
    launchTime: inst.LaunchTime?.toISOString() || "",
  };
}

/* ── VPN Status ───────────────────────────────────────────── */

export async function getVPNStatus(): Promise<VPNStatus> {
  try {
    const cmd = new DescribeVpnConnectionsCommand({});
    const res = await ec2Client.send(cmd);
    const conn = res.VpnConnections?.[0];

    if (!conn) {
      return {
        tunnel1: "unknown", tunnel2: "unknown",
        tunnel1Ip: config.vpnTunnel1Ip, tunnel2Ip: config.vpnTunnel2Ip,
        lastHandshake: "—",
      };
    }

    const t1 = conn.VgwTelemetry?.[0];
    const t2 = conn.VgwTelemetry?.[1];

    return {
      tunnel1: t1?.Status === "UP" ? "up" : "down",
      tunnel2: t2?.Status === "UP" ? "up" : "down",
      tunnel1Ip: t1?.OutsideIpAddress || config.vpnTunnel1Ip,
      tunnel2Ip: t2?.OutsideIpAddress || config.vpnTunnel2Ip,
      lastHandshake: t1?.LastStatusChange?.toISOString() || "—",
    };
  } catch (error) {
    console.error("getVPNStatus error:", error);
    return {
      tunnel1: "unknown", tunnel2: "unknown",
      tunnel1Ip: config.vpnTunnel1Ip, tunnel2Ip: config.vpnTunnel2Ip,
      lastHandshake: "—",
    };
  }
}

/* ── Burst Management ─────────────────────────────────────── */

export async function getBurstStatus(): Promise<BurstStatus> {
  try {
    const cmd = new DescribeInstancesCommand({
      Filters: [
        { Name: "tag:ManagedBy", Values: ["cloud-burst-script"] },
        { Name: "instance-state-name", Values: ["pending", "running", "stopping"] },
      ],
    });
    const res = await ec2Client.send(cmd);
    const instances: BurstInstance[] = [];

    for (const reservation of res.Reservations || []) {
      for (const inst of reservation.Instances || []) {
        const trigger = inst.Tags?.find((t) => t.Key === "BurstTrigger")?.Value || "";
        const [cpuStr, ramStr] = trigger.replace("CPU=", "").replace("RAM=", "").split(",");
        instances.push({
          instanceId: inst.InstanceId || "",
          instanceType: inst.InstanceType || "",
          state: inst.State?.Name || "unknown",
          publicIp: inst.PublicIpAddress || "—",
          launchedAt: inst.LaunchTime?.toISOString() || "",
          cpuTrigger: parseFloat(cpuStr) || 0,
          ramTrigger: parseFloat(ramStr) || 0,
        });
      }
    }

    return {
      active: instances.length > 0,
      instances,
      totalLaunches: instances.length,
    };
  } catch (error) {
    console.error("getBurstStatus error:", error);
    return { active: false, instances: [], totalLaunches: 0 };
  }
}

export async function launchBurstInstance(instanceType: string): Promise<{
  success: boolean;
  instanceId?: string;
  error?: string;
}> {
  try {
    const cmd = new RunInstancesCommand({
      ImageId: "ami-0f58b397bc5c1f2e8",
      InstanceType: instanceType as any,
      MinCount: 1,
      MaxCount: 1,
      KeyName: config.ec2KeyPairName,
      SubnetId: config.publicSubnetId,
      SecurityGroupIds: [config.ec2SecurityGroup],
      TagSpecifications: [
        {
          ResourceType: "instance",
          Tags: [
            { Key: "Name", Value: "hybrid-cloud-burst" },
            { Key: "Project", Value: "hybrid-cloud" },
            { Key: "ManagedBy", Value: "cloud-burst-script" },
            { Key: "LaunchedAt", Value: new Date().toISOString() },
            { Key: "BurstTrigger", Value: "CPU=manual,RAM=manual" },
          ],
        },
      ],
      MetadataOptions: { HttpTokens: "required", HttpEndpoint: "enabled" },
    });

    const res = await ec2Client.send(cmd);
    const instanceId = res.Instances?.[0]?.InstanceId;
    return { success: true, instanceId };
  } catch (error: any) {
    console.error("launchBurstInstance error:", error);
    return { success: false, error: error.message };
  }
}

export async function terminateBurstInstance(instanceId: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const cmd = new TerminateInstancesCommand({
      InstanceIds: [instanceId],
    });
    await ec2Client.send(cmd);
    return { success: true };
  } catch (error: any) {
    console.error("terminateBurstInstance error:", error);
    return { success: false, error: error.message };
  }
}

export async function triggerStressTest(): Promise<{ success: boolean; message?: string; error?: string }> {
  try {
    const res = await fetch("http://127.0.0.1:8080/stress_test", { method: "GET" });
    if (!res.ok) {
      throw new Error(`HTTP Error: ${res.status}`);
    }
    const data = await res.json();
    return { success: true, message: data.status || "Stress test triggered" };
  } catch (error: any) {
    console.error("triggerStressTest error:", error);
    return { success: false, error: error.message };
  }
}
