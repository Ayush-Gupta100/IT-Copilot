import { Link } from "react-router-dom";
import { Ticket as TicketIcon, CircleCheck, ShieldCheck, Bot, ArrowRight, Clock } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/common/error-state";
import { useDashboard } from "../hooks/use-dashboard";
import { ROUTES } from "@/utils/env";
import { timeAgo } from "@/utils/formatters";
import type { TicketPriority } from "@/types";

const PRIORITY_STYLES: Record<TicketPriority, { label: string; bar: string; badge: "secondary" | "info" | "warning" | "destructive" }> = {
  low: { label: "Low", bar: "bg-sky-500", badge: "info" },
  medium: { label: "Medium", bar: "bg-emerald-500", badge: "secondary" },
  high: { label: "High", bar: "bg-amber-500", badge: "warning" },
  critical: { label: "Critical", bar: "bg-red-500", badge: "destructive" },
};

function StatCard({
  label,
  value,
  icon,
  sub,
}: {
  label: string;
  value: number | string;
  icon: React.ReactNode;
  sub?: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-primary/10 text-primary">
          {icon}
        </div>
        <div>
          <p className="text-2xl font-semibold leading-none">{value}</p>
          <p className="mt-1 text-sm text-muted-foreground">{label}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const { data, isPending, isError, refetch } = useDashboard();
  const totalPriority = data
    ? Object.values(data.priorityDistribution).reduce((a, b) => a + b, 0) || 1
    : 1;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Overview of support activity, tickets and AI usage."
        actions={
          <Button asChild>
            <Link to={ROUTES.CHAT}>
              <Bot className="h-4 w-4" /> Ask IT Copilot
            </Link>
          </Button>
        }
      />

      {isPending && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      )}

      {isError && <ErrorState onRetry={() => void refetch()} message="Could not load dashboard data." />}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <StatCard label="Total tickets" value={data.totalTickets} icon={<TicketIcon className="h-5 w-5" />} />
            <StatCard label="Open tickets" value={data.openTickets} icon={<Clock className="h-5 w-5" />} />
            <StatCard label="Resolved tickets" value={data.resolvedTickets} icon={<CircleCheck className="h-5 w-5" />} />
            <StatCard
              label="Pending approvals"
              value={data.pendingApprovals}
              icon={<ShieldCheck className="h-5 w-5" />}
            />
            <StatCard label="AI interactions" value={data.aiInteractions.toLocaleString()} icon={<Bot className="h-5 w-5" />} />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            {/* Priority distribution */}
            <Card>
              <CardHeader>
                <CardTitle>Ticket priority distribution</CardTitle>
                <CardDescription>Breakdown by priority level</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {(Object.keys(data.priorityDistribution) as TicketPriority[]).map((priority) => {
                  const count = data.priorityDistribution[priority];
                  const pct = Math.round((count / totalPriority) * 100);
                  const style = PRIORITY_STYLES[priority];
                  return (
                    <div key={priority}>
                      <div className="mb-1 flex items-center justify-between text-sm">
                        <span className="capitalize">{style.label}</span>
                        <span className="text-muted-foreground">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div
                          className={`h-full rounded-full ${style.bar} transition-all`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Recent support requests */}
            <Card className="lg:col-span-1">
              <CardHeader>
                <CardTitle>Recent support requests</CardTitle>
                <CardDescription>Latest tickets raised</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.recentTickets.length === 0 && (
                  <p className="text-sm text-muted-foreground">No recent tickets.</p>
                )}
                {data.recentTickets.map((ticket) => (
                  <Link
                    key={ticket.id}
                    to={`/tickets/${ticket.id}`}
                    className="group flex items-start justify-between gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium group-hover:text-primary">
                        {ticket.title}
                      </p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {ticket.createdByName ?? "Unknown"} · {timeAgo(ticket.createdAt)}
                      </p>
                    </div>
                    <Badge variant={PRIORITY_STYLES[ticket.priority].badge} className="capitalize">
                      {ticket.priority}
                    </Badge>
                  </Link>
                ))}
                <Button variant="ghost" size="sm" asChild className="w-full">
                  <Link to={ROUTES.TICKETS}>
                    View all tickets <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>

            {/* Recent activity */}
            <Card>
              <CardHeader>
                <CardTitle>Recent activity</CardTitle>
                <CardDescription>Latest events across the platform</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {data.recentActivity.length === 0 && (
                  <p className="text-sm text-muted-foreground">No recent activity.</p>
                )}
                {data.recentActivity.map((activity) => (
                  <div key={activity.id} className="flex gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                      {activity.type === "ticket" && <TicketIcon className="h-4 w-4" />}
                      {activity.type === "approval" && <ShieldCheck className="h-4 w-4" />}
                      {activity.type === "chat" && <Bot className="h-4 w-4" />}
                      {activity.type === "document" && <CircleCheck className="h-4 w-4" />}
                      {activity.type === "system" && <Clock className="h-4 w-4" />}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm">{activity.description}</p>
                      <p className="text-xs text-muted-foreground">
                        {activity.actor ? `${activity.actor} · ` : ""}
                        {timeAgo(activity.createdAt)}
                      </p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
