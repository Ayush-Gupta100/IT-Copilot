import apiClient from "./api-client";
import { env } from "@/utils/env";
import { mockTicketApi } from "./mock-api";
import {
  backendTicketAssignee,
  backendTicketStatus,
  mapTicket,
  ticketStatusPath,
  toBackendTicketPriority,
  toBackendTicketStatus,
  toPaginatedResponse,
} from "./backend-adapters";
import type {
  CreateTicketPayload,
  PaginatedResponse,
  Ticket,
  TicketFilters,
  UpdateTicketPayload,
} from "@/types";

async function patchTicket(id: string, payload: Record<string, unknown>): Promise<unknown> {
  const { data } = await apiClient.patch(`/tickets/${id}`, payload);
  return data;
}

export const ticketApi = {
  async list(params?: TicketFilters): Promise<PaginatedResponse<Ticket>> {
    if (env.VITE_USE_MOCK_API) return mockTicketApi.list(params);

    const page = params?.page ?? 1;
    const pageSize = params?.pageSize ?? 20;
    const priority = params?.priority && params.priority !== "all" ? params.priority : undefined;
    const needsClientFilter = Boolean(params?.search || priority);
    const { data } = await apiClient.get("/tickets", {
      params: {
        page: needsClientFilter ? 1 : page,
        per_page: needsClientFilter ? 100 : pageSize,
        status: params?.status && params.status !== "all" ? toBackendTicketStatus(params.status) : undefined,
      },
    });
    const mapped = toPaginatedResponse(data, mapTicket);
    if (!needsClientFilter) return mapped;

    let filtered = mapped.data;
    if (priority) filtered = filtered.filter((ticket) => ticket.priority === priority);
    if (params?.search) {
      const query = params.search.toLowerCase();
      filtered = filtered.filter(
        (ticket) =>
          ticket.title.toLowerCase().includes(query) || ticket.description.toLowerCase().includes(query),
      );
    }
    const start = (page - 1) * pageSize;
    return {
      data: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page,
      pageSize,
      totalPages: filtered.length ? Math.ceil(filtered.length / pageSize) : 0,
    };
  },

  async get(id: string): Promise<Ticket> {
    if (env.VITE_USE_MOCK_API) return mockTicketApi.get(id);
    const { data } = await apiClient.get(`/tickets/${id}`);
    return mapTicket(data);
  },

  async create(payload: CreateTicketPayload): Promise<Ticket> {
    if (env.VITE_USE_MOCK_API) return mockTicketApi.create(payload);
    const { data } = await apiClient.post("/tickets", {
      title: payload.title,
      description: payload.description,
      priority: toBackendTicketPriority(payload.priority),
    });
    return mapTicket(data);
  },

  async update(id: string, payload: UpdateTicketPayload): Promise<Ticket> {
    if (env.VITE_USE_MOCK_API) return mockTicketApi.update(id, payload);

    const currentResponse = await apiClient.get(`/tickets/${id}`);
    let current: unknown = currentResponse.data;

    if (payload.assignedTo && payload.assignedTo !== backendTicketAssignee(current)) {
      const { data } = await apiClient.post(`/tickets/${id}/assign`, {
        assigned_to: payload.assignedTo,
      });
      current = data;
    }

    const patchPayload: Record<string, unknown> = {};
    if (payload.title !== undefined) patchPayload.title = payload.title;
    if (payload.description !== undefined) patchPayload.description = payload.description;
    if (payload.priority !== undefined) patchPayload.priority = toBackendTicketPriority(payload.priority);
    if (Object.keys(patchPayload).length > 0) {
      current = await patchTicket(id, patchPayload);
    }

    if (payload.status !== undefined) {
      const desired = toBackendTicketStatus(payload.status);
      const path = ticketStatusPath(backendTicketStatus(current), desired);
      for (const step of path) {
        if (step === "RESOLVED" && payload.resolutionNotes) {
          const { data } = await apiClient.post(`/tickets/${id}/resolve`, {
            resolution_note: payload.resolutionNotes,
          });
          current = data;
        } else {
          current = await patchTicket(id, { status: step });
        }
      }
    } else if (payload.resolutionNotes && backendTicketStatus(current) === "RESOLVED") {
      const { data } = await apiClient.post(`/tickets/${id}/resolve`, {
        resolution_note: payload.resolutionNotes,
      });
      current = data;
    }

    return mapTicket(current);
  },
};
