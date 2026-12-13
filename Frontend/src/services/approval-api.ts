import apiClient from "./api-client";
import { env } from "@/utils/env";
import { mockApprovalApi } from "./mock-api";
import { mapApproval, toBackendApprovalStatus, toBackendPageParams, toPaginatedResponse } from "./backend-adapters";
import type { Approval, PaginatedResponse, QueryParams } from "@/types";

export const approvalApi = {
  async list(params?: QueryParams & { status?: string }): Promise<PaginatedResponse<Approval>> {
    if (env.VITE_USE_MOCK_API) return mockApprovalApi.list(params);
    const { data } = await apiClient.get("/approvals", {
      params: {
        ...toBackendPageParams(params),
        status: params?.status ? toBackendApprovalStatus(params.status) : undefined,
      },
    });
    return toPaginatedResponse(data, mapApproval);
  },

  async pending(): Promise<PaginatedResponse<Approval>> {
    if (env.VITE_USE_MOCK_API) return mockApprovalApi.list({ status: "pending" });
    const { data } = await apiClient.get("/approvals", {
      params: { page: 1, per_page: 50, status: "PENDING" },
    });
    return toPaginatedResponse(data, mapApproval);
  },

  async approve(id: string): Promise<Approval> {
    if (env.VITE_USE_MOCK_API) return mockApprovalApi.approve(id);
    const { data } = await apiClient.post(`/approvals/${id}/approve`, {});
    return mapApproval(data);
  },

  async reject(id: string, reason?: string): Promise<Approval> {
    if (env.VITE_USE_MOCK_API) return mockApprovalApi.reject(id, reason);
    const { data } = await apiClient.post(`/approvals/${id}/reject`, { reason });
    return mapApproval(data);
  },
};
