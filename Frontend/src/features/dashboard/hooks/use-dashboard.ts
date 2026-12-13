import { useQuery } from "@tanstack/react-query";
import { adminApi } from "@/services/admin-api";
import { ticketApi } from "@/services/ticket-api";
import { approvalApi } from "@/services/approval-api";
import { QUERY_KEYS } from "@/utils/env";
import type { AnalyticsOverview } from "@/types";

/** Dashboard overview — aggregates admin analytics when available. */
export function useDashboard() {
  return useQuery<AnalyticsOverview>({
    queryKey: QUERY_KEYS.dashboard,
    queryFn: async () => {
      // Prefer the aggregate analytics endpoint; fall back to composing
      // from tickets + approvals so the dashboard works for non-admin roles too.
      try {
        return await adminApi.analytics();
      } catch {
        const [tickets, approvals] = await Promise.all([
          ticketApi.list({ page: 1, pageSize: 50 }),
          approvalApi.pending(),
        ]);
        const priorityDistribution = { low: 0, medium: 0, high: 0, critical: 0 } as AnalyticsOverview["priorityDistribution"];
        for (const t of tickets.data) priorityDistribution[t.priority]++;
        return {
          totalTickets: tickets.total,
          openTickets: tickets.data.filter((t) => t.status === "open").length,
          resolvedTickets: tickets.data.filter((t) => t.status === "resolved" || t.status === "closed").length,
          pendingApprovals: approvals.total,
          aiInteractions: 0,
          priorityDistribution,
          toolExecutions: { total: 0, succeeded: 0, failed: 0 },
          recentActivity: [],
          recentTickets: tickets.data.slice(0, 5),
        };
      }
    },
    staleTime: 60_000,
  });
}
