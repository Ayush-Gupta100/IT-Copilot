import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/common/error-state";
import { EmptyState } from "@/components/common/empty-state";
import { useAuditLogs } from "../hooks/use-admin";
import { formatDateTime } from "@/utils/formatters";
import type { AuditLog } from "@/types";

const ACTION_VARIANTS: Record<string, "info" | "success" | "warning" | "destructive" | "secondary"> = {
  created: "info",
  approved: "success",
  uploaded: "info",
  rejected: "destructive",
  deleted: "destructive",
  login: "secondary",
};

function actionVariant(action: string): "info" | "success" | "warning" | "destructive" | "secondary" {
  for (const [key, variant] of Object.entries(ACTION_VARIANTS)) {
    if (action.includes(key)) return variant;
  }
  return "secondary";
}

export function AuditLogsPage() {
  const { data, isPending, isError, refetch } = useAuditLogs({ page: 1, pageSize: 50 });

  return (
    <div>
      <PageHeader
        title="Audit Logs"
        description="Security-relevant events recorded by the backend (logins, ticket changes, approvals, uploads)."
      />

      {isPending && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      )}

      {isError && <ErrorState onRetry={() => void refetch()} />}

      {data && data.data.length === 0 && (
        <EmptyState title="No audit events" description="Events will appear here once users interact with the system." />
      )}

      {data && data.data.length > 0 && (
        <Card>
          <CardContent className="divide-y p-0">
            {data.data.map((log: AuditLog) => (
              <div key={log.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <Badge variant={actionVariant(log.action)} className="font-mono text-xs">
                  {log.action}
                </Badge>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">
                    {log.actorEmail ?? "System"}
                    {log.resource ? (
                      <span className="text-muted-foreground"> · resource {log.resource}</span>
                    ) : null}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDateTime(log.createdAt)}
                    {log.ipAddress ? ` · ${log.ipAddress}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
