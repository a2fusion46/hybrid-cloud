"use server";

import {
  DescribeDBInstancesCommand,
} from "@aws-sdk/client-rds";
import {
  ListBucketsCommand,
  GetBucketVersioningCommand,
  GetBucketEncryptionCommand,
  GetPublicAccessBlockCommand,
  ListObjectsV2Command,
} from "@aws-sdk/client-s3";
import { rdsClient, s3Client, config } from "@/lib/aws/clients";
import type { RDSInstance, S3BucketInfo } from "@/lib/types";

/* ── RDS ──────────────────────────────────────────────────── */

export async function getRDSInstances(): Promise<RDSInstance[]> {
  try {
    const cmd = new DescribeDBInstancesCommand({});
    const res = await rdsClient.send(cmd);

    return (res.DBInstances || []).map((db) => ({
      identifier: db.DBInstanceIdentifier || "",
      engine: db.Engine || "",
      engineVersion: db.EngineVersion || "",
      instanceClass: db.DBInstanceClass || "",
      status: db.DBInstanceStatus || "unknown",
      endpoint: db.Endpoint?.Address || "—",
      port: db.Endpoint?.Port || 3306,
      encrypted: db.StorageEncrypted || false,
      multiAz: db.MultiAZ || false,
      storageGb: db.AllocatedStorage || 0,
    }));
  } catch (error) {
    console.error("getRDSInstances error:", error);
    return [];
  }
}

/* ── S3 ───────────────────────────────────────────────────── */

export async function getS3Buckets(): Promise<S3BucketInfo[]> {
  try {
    const bucketName = config.s3BucketName;
    if (!bucketName) return [];

    let versioning = "Disabled";
    try {
      const vRes = await s3Client.send(new GetBucketVersioningCommand({ Bucket: bucketName }));
      versioning = vRes.Status || "Disabled";
    } catch { /* ignore */ }

    let encryption = "None";
    try {
      const eRes = await s3Client.send(new GetBucketEncryptionCommand({ Bucket: bucketName }));
      encryption = eRes.ServerSideEncryptionConfiguration?.Rules?.[0]
        ?.ApplyServerSideEncryptionByDefault?.SSEAlgorithm || "None";
    } catch { /* ignore */ }

    let publicAccess = false;
    try {
      const pRes = await s3Client.send(new GetPublicAccessBlockCommand({ Bucket: bucketName }));
      publicAccess = !(
        pRes.PublicAccessBlockConfiguration?.BlockPublicAcls &&
        pRes.PublicAccessBlockConfiguration?.BlockPublicPolicy
      );
    } catch { /* ignore */ }

    let objectCount = 0;
    let totalSize = 0;
    try {
      const lRes = await s3Client.send(new ListObjectsV2Command({ Bucket: bucketName, MaxKeys: 1000 }));
      objectCount = lRes.KeyCount || 0;
      totalSize = (lRes.Contents || []).reduce((sum, obj) => sum + (obj.Size || 0), 0);
    } catch { /* ignore */ }

    return [
      {
        name: bucketName,
        region: config.region,
        versioning,
        encryption,
        publicAccess,
        objectCount,
        totalSizeBytes: totalSize,
      },
    ];
  } catch (error) {
    console.error("getS3Buckets error:", error);
    return [];
  }
}
