import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Approval } from "@/types";

const RISK_MAP: Record<Approval["riskLevel"], { label: string; variant: "secondary" | "success" | "warning" | "destructive" }> = {
  low: { label: "Low risk", variant: "success" },
  medium: { label: "Medium risk", variant: "warning" },
  high: { label: "High risk", variant: "destructive" },
  critical: { label: "Critical risk", variant: "destructive" },
};

export function RiskBadge({ riskLevel, className }: { riskLevel: Approval["riskLevel"]; className?: string }) {
  const config = RISK_MAP[riskLevel];
  return (
    <Badge variant={config.variant} className={cn(className)}>
      {config.label}
    </Badge>
  );
}

const STATUS_MAP: Record<Approval["status"], { label: string; variant: "secondary" | "success" | "warning" | "destructive" }> = {
  pending: { label: "Pending", variant: "warning" },
  approved: { label: "Approved", variant: "success" },
  rejected: { label: "Rejected", variant: "destructive" },
  expired: { label: "Expired", variant: "secondary" },
};

export function ApprovalStatusBadge({ status, className }: { status: Approval["status"]; className?: string }) {
  const config = STATUS_MAP[status];
  return (
    <Badge variant={config.variant} className={cn(className)}>
      {config.label}
    </Badge>
  );
}

/** Pretty-prints requested operation arguments (never executed on the frontend). */
export function ArgumentsView({ args }: { args: Record<string, unknown> }) {
  if (!args || Object.keys(args).length === 0) {
    return <p className="text-sm text-muted-foreground">No arguments provided.</p>;
  }
  return (
    <div className="space-y-1.5">
      {Object.entries(args).map(([key, value]) => (
        <div key={key} className="flex flex-wrap gap-2 text-sm">
          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{key}</code>
          <span className="break-all">{typeof value === "string" ? value : JSON.stringify(value)}</span>
        </div>
      ))}
    </div>
  );
}
