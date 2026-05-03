import {
  Server,
  Database,
  HardDrive,
  Lock,
  Globe,
  CheckCircle,
  XCircle,
  Shield,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getEC2Instances } from "@/actions/ec2-actions";
import { getRDSInstances, getS3Buckets } from "@/actions/resource-actions";
import { formatBytes } from "@/lib/utils";

export const dynamic = "force-dynamic";

function stateBadge(state: string) {
  const map: Record<string, "success" | "destructive" | "warning" | "info"> = {
    running: "success", available: "success",
    stopped: "destructive", "stopping": "warning",
    pending: "warning", "creating": "warning",
    terminated: "destructive",
  };
  return <Badge variant={map[state] || "outline"}>{state}</Badge>;
}

export default async function ResourcesPage() {
  const [ec2Instances, rdsInstances, s3Buckets] = await Promise.all([
    getEC2Instances(),
    getRDSInstances(),
    getS3Buckets(),
  ]);

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6">
        <h1 className="text-4xl font-bold tracking-tight text-slate-900">
          AWS Resources
        </h1>
        <p className="text-slate-600 mt-2">
          Inventory of all cloud resources in your hybrid infrastructure
        </p>
      </div>

      {/* EC2 Instances */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Server className="h-5 w-5 text-orange-600" />
            EC2 Instances
            <Badge variant="outline" className="ml-2">{ec2Instances.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {ec2Instances.length === 0 ? (
            <p className="text-sm text-slate-600 py-4">No EC2 instances found in VPC</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    <th className="text-left py-3 px-2 text-slate-600 font-semibold">Name</th>
                    <th className="text-left py-3 px-2 text-slate-600 font-semibold">Instance ID</th>
                    <th className="text-left py-3 px-2 text-slate-600 font-semibold">Type</th>
                    <th className="text-left py-3 px-2 text-slate-600 font-semibold">State</th>
                    <th className="text-left py-3 px-2 text-slate-600 font-semibold">Public IP</th>
                    <th className="text-left py-3 px-2 text-slate-600 font-semibold">Private IP</th>
                    <th className="text-left py-3 px-2 text-slate-600 font-semibold">AZ</th>
                  </tr>
                </thead>
                <tbody>
                  {ec2Instances.map((inst) => (
                    <tr key={inst.instanceId} className="border-b border-slate-200 hover:bg-slate-50">
                      <td className="py-3 px-2 font-medium text-slate-900">{inst.name}</td>
                      <td className="py-3 px-2 font-mono text-xs text-slate-600">{inst.instanceId}</td>
                      <td className="py-3 px-2"><Badge variant="outline">{inst.type}</Badge></td>
                      <td className="py-3 px-2">{stateBadge(inst.state)}</td>
                      <td className="py-3 px-2 font-mono text-xs text-slate-700">{inst.publicIp}</td>
                      <td className="py-3 px-2 font-mono text-xs text-slate-700">{inst.privateIp}</td>
                      <td className="py-3 px-2 text-xs text-slate-600">{inst.az}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* RDS Instances */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-5 w-5 text-blue-600" />
            RDS Databases
            <Badge variant="outline" className="ml-2">{rdsInstances.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {rdsInstances.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No RDS instances found</p>
          ) : (
            <div className="space-y-3">
              {rdsInstances.map((db) => (
                <div key={db.identifier} className="p-4 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{db.identifier}</p>
                      {stateBadge(db.status)}
                    </div>
                    <div className="flex items-center gap-2">
                      {db.encrypted && (
                        <Badge variant="success"><Lock className="h-3 w-3 mr-1" />Encrypted</Badge>
                      )}
                      {db.multiAz && (
                        <Badge variant="info"><Globe className="h-3 w-3 mr-1" />Multi-AZ</Badge>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Engine</p>
                      <p>{db.engine} {db.engineVersion}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Class</p>
                      <p className="font-mono">{db.instanceClass}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Storage</p>
                      <p>{db.storageGb} GB</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Endpoint</p>
                      <p className="font-mono text-xs truncate">{db.endpoint}:{db.port}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* S3 Buckets */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <HardDrive className="h-5 w-5 text-purple-400" />
            S3 Buckets
            <Badge variant="outline" className="ml-2">{s3Buckets.length}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {s3Buckets.length === 0 ? (
            <p className="text-sm text-muted-foreground py-4">No S3 buckets configured</p>
          ) : (
            <div className="space-y-3">
              {s3Buckets.map((bucket) => (
                <div key={bucket.name} className="p-4 rounded-lg bg-white/[0.03] border border-white/[0.06]">
                  <div className="flex items-center justify-between mb-3">
                    <p className="font-medium font-mono">{bucket.name}</p>
                    <div className="flex items-center gap-2">
                      {!bucket.publicAccess ? (
                        <Badge variant="success"><Shield className="h-3 w-3 mr-1" />Private</Badge>
                      ) : (
                        <Badge variant="destructive"><Globe className="h-3 w-3 mr-1" />Public</Badge>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                    <div>
                      <p className="text-xs text-muted-foreground">Region</p>
                      <p>{bucket.region}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Versioning</p>
                      <div className="flex items-center gap-1">
                        {bucket.versioning === "Enabled" ? (
                          <CheckCircle className="h-3.5 w-3.5 text-emerald-400" />
                        ) : (
                          <XCircle className="h-3.5 w-3.5 text-red-400" />
                        )}
                        {bucket.versioning}
                      </div>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Encryption</p>
                      <p>{bucket.encryption}</p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Objects / Size</p>
                      <p>{bucket.objectCount} / {formatBytes(bucket.totalSizeBytes)}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
