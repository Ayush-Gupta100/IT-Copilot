import { Badge } from "@/components/ui/badge";
import type { TicketPriority, TicketStatus } from "@/types";
import { cn } from "@/lib/utils";

const STATUS_MAP: Record<TicketStatus, { label: string; variant: "secondary" | "info" | "success" | "warning" | "destructive" | "outline" }> = {
  open: { label: "Open", variant: "info" },
  in_progress: { label: "In progress", variant: "warning" },
  resolved: { label: "Resolved", variant: "success" },
  closed: { label: "Closed", variant: "secondary" },
  escalated: { label: "Escalated", variant: "destructive" },
};

export function TicketStatusBadge({ status, className }: { status: TicketStatus; className?: string }) {
  const config = STATUS_MAP[status];
  return (
    <Badge variant={config.variant} className={cn("capitalize", className)}>
      {config.label}
    </Badge>
  );
}

const PRIORITY_MAP: Record<TicketPriority, { label: string; variant: "secondary" | "info" | "success" | "warning" | "destructive" }> = {
  low: { label: "Low", variant: "info" },
  medium: { label: "Medium", variant: "secondary" },
  high: { label: "High", variant: "warning" },
  critical: { label: "Critical", variant: "destructive" },
};

export function TicketPriorityBadge({ priority, className }: { priority: TicketPriority; className?: string }) {
  const config = PRIORITY_MAP[priority];
  return (
    <Badge variant={config.variant} className={cn("capitalize", className)}>
      {config.label}
    </Badge>
  );
}

export const STATUS_LABELS = Object.fromEntries(
  Object.entries(STATUS_MAP).map(([k, v]) => [k, v.label]),
) as Record<TicketStatus, string>;

export const PRIORITY_LABELS = Object.fromEntries(
  Object.entries(PRIORITY_MAP).map(([k, v]) => [k, v.label]),
) as Record<TicketPriority, string>;
