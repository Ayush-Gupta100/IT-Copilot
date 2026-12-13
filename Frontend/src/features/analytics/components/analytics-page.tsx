import { Timer, Target, ArrowUpCircle, ThumbsUp, Wrench, Ticket as TicketIcon, CircleCheck } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/common/error-state";
import { Progress } from "@/components/ui/progress";
import { useAnalytics } from "../hooks/use-analytics";
import { formatDurationMs, formatPercent } from "@/utils/formatters";

function MetricCard({
  label,
  value,
  sub,
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ReactNode;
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

export function AnalyticsPage() {
  const { data, isPending, isError, refetch } = useAnalytics();

  const resolutionRate =
    data && data.totalTickets > 0
      ? data.resolvedTickets / data.totalTickets
      : undefined;

  const toolSuccessRate =
    data && data.toolExecutions.total > 0
      ? data.toolExecutions.succeeded / data.toolExecutions.total
      : undefined;

  return (
    <div>
      <PageHeader
        title="Analytics"
        description="Support and AI performance metrics from the backend."
      />

      {isPending && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      )}

      {isError && <ErrorState onRetry={() => void refetch()} message="Could not load analytics." />}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard
              label="Ticket resolution rate"
              value={formatPercent(resolutionRate)}
              sub={`${data.resolvedTickets} of ${data.totalTickets} tickets resolved`}
              icon={<CircleCheck className="h-5 w-5" />}
            />
            <MetricCard
              label="Avg agent response time"
              value={formatDurationMs(data.avgAgentResponseTimeMs)}
              sub="First token to completed answer"
              icon={<Timer className="h-5 w-5" />}
            />
            <MetricCard
              label="Retrieval quality"
              value={formatPercent(data.avgRetrievalQuality)}
              sub="Average source relevance score"
              icon={<Target className="h-5 w-5" />}
            />
            <MetricCard
              label="Escalation rate"
              value={formatPercent(data.escalationRate)}
              sub="Share of AI chats escalated to tickets"
              icon={<ArrowUpCircle className="h-5 w-5" />}
            />
            <MetricCard
              label="Positive feedback"
              value={formatPercent(data.positiveFeedbackRate)}
              sub="Thumbs-up share of rated answers"
              icon={<ThumbsUp className="h-5 w-5" />}
            />
            <MetricCard
              label="Tool executions"
              value={String(data.toolExecutions.total)}
              sub={`${data.toolExecutions.succeeded} succeeded · ${data.toolExecutions.failed} failed`}
              icon={<Wrench className="h-5 w-5" />}
            />
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Ticket resolution</CardTitle>
                <CardDescription>Resolved vs total tickets</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span>Resolved</span>
                  <span className="text-muted-foreground">
                    {data.resolvedTickets}/{data.totalTickets}
                  </span>
                </div>
                <Progress value={Math.round((resolutionRate ?? 0) * 100)} />
                <div className="flex justify-between text-sm">
                  <span>Open</span>
                  <span className="text-muted-foreground">{data.openTickets}</span>
                </div>
                <Progress value={data.totalTickets ? Math.round((data.openTickets / data.totalTickets) * 100) : 0} />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Tool execution success</CardTitle>
                <CardDescription>Backend-executed operations after approval</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span>Success rate</span>
                  <span className="text-muted-foreground">{formatPercent(toolSuccessRate)}</span>
                </div>
                <Progress value={Math.round((toolSuccessRate ?? 0) * 100)} />
                <div className="grid grid-cols-3 gap-3 pt-2 text-center">
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-lg font-semibold">{data.toolExecutions.total}</p>
                    <p className="text-xs text-muted-foreground">Total</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-lg font-semibold text-emerald-600">{data.toolExecutions.succeeded}</p>
                    <p className="text-xs text-muted-foreground">Succeeded</p>
                  </div>
                  <div className="rounded-lg bg-muted/50 p-3">
                    <p className="text-lg font-semibold text-destructive">{data.toolExecutions.failed}</p>
                    <p className="text-xs text-muted-foreground">Failed</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>

          <Card className="mt-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TicketIcon className="h-4 w-4 text-muted-foreground" />
                AI interactions
              </CardTitle>
              <CardDescription>Total assistant responses served</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-3xl font-semibold">{data.aiInteractions.toLocaleString()}</p>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
