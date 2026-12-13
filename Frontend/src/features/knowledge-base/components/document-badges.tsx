import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { DocumentStatus } from "@/types";

const STATUS_MAP: Record<DocumentStatus, { label: string; variant: "secondary" | "info" | "success" | "destructive" }> = {
  uploaded: { label: "Uploaded", variant: "info" },
  processing: { label: "Processing", variant: "info" },
  indexed: { label: "Indexed", variant: "success" },
  failed: { label: "Failed", variant: "destructive" },
};

export function DocumentStatusBadge({ status, className }: { status: DocumentStatus; className?: string }) {
  const config = STATUS_MAP[status];
  return (
    <Badge variant={config.variant} className={cn(className)}>
      {config.label}
    </Badge>
  );
}

const PERMISSION_LABELS: Record<string, string> = {
  private: "Private",
  department: "Department",
  public: "Everyone",
};

export function PermissionBadge({ permission, className }: { permission: string; className?: string }) {
  return (
    <Badge variant="outline" className={cn(className)}>
      {PERMISSION_LABELS[permission] ?? permission}
    </Badge>
  );
}
