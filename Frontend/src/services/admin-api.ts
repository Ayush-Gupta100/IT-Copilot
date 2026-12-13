import apiClient from "./api-client";
import { env } from "@/utils/env";
import { mockAdminApi } from "./mock-api";
import { ticketApi } from "./ticket-api";
import { mapAnalytics, mapAuditLog, mapUser, toBackendPageParams, toBackendRole, toPaginatedResponse } from "./backend-adapters";
import type { AnalyticsOverview, AuditLog, PaginatedResponse, QueryParams, User } from "@/types";

export const adminApi = {
  async analytics(): Promise<AnalyticsOverview> {
    if (env.VITE_USE_MOCK_API) return mockAdminApi.analytics();

    const [analyticsResponse, metricsResponse, ticketsPage] = await Promise.all([
      apiClient.get("/admin/analytics"),
      apiClient.get("/admin/agent-metrics").catch(() => null),
      ticketApi.list({ page: 1, pageSize: 5 }).catch(() => null),
    ]);

    return mapAnalytics(analyticsResponse.data, {
      agentMetrics: metricsResponse?.data,
      recentTickets: ticketsPage?.data ?? [],
    });
  },

  async auditLogs(params?: QueryParams): Promise<PaginatedResponse<AuditLog>> {
    if (env.VITE_USE_MOCK_API) return mockAdminApi.auditLogs(params);
    const { data } = await apiClient.get("/admin/audit-logs", {
      params: toBackendPageParams(params),
    });
    return toPaginatedResponse(data, mapAuditLog);
  },

  async users(params?: QueryParams): Promise<PaginatedResponse<User>> {
    if (env.VITE_USE_MOCK_API) return mockAdminApi.users();
    const { data } = await apiClient.get("/users", {
      params: toBackendPageParams(params),
    });
    return toPaginatedResponse(data, mapUser);
  },

  async updateUserRole(userId: string, role: User["role"]): Promise<User> {
    if (env.VITE_USE_MOCK_API) {
      await new Promise((r) => setTimeout(r, 200));
      const { MOCK_USERS } = await import("./mock-api");
      const user = MOCK_USERS.find((u) => u.id === userId);
      if (!user) throw new Error("User not found");
      user.role = role;
      return user;
    }
    const { data } = await apiClient.patch(`/users/${userId}/role`, {
      role: toBackendRole(role),
    });
    return mapUser(data);
  },
};
