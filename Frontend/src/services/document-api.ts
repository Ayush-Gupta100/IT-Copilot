import apiClient from "./api-client";
import { env } from "@/utils/env";
import { mockDocumentApi } from "./mock-api";
import { mapDocument, toBackendPageParams, toPaginatedResponse } from "./backend-adapters";
import type { KnowledgeDocument, PaginatedResponse, QueryParams } from "@/types";

export const documentApi = {
  async list(params?: QueryParams): Promise<PaginatedResponse<KnowledgeDocument>> {
    if (env.VITE_USE_MOCK_API) return mockDocumentApi.list(params);

    const page = params?.page ?? 1;
    const pageSize = params?.pageSize ?? 20;
    const { data } = await apiClient.get("/documents", {
      params: params?.search ? { page: 1, per_page: 100 } : toBackendPageParams(params),
    });
    const mapped = toPaginatedResponse(data, mapDocument);
    if (!params?.search) return mapped;

    const query = params.search.toLowerCase();
    const filtered = mapped.data.filter(
      (doc) => doc.title.toLowerCase().includes(query) || doc.fileName.toLowerCase().includes(query),
    );
    const start = (page - 1) * pageSize;
    return {
      data: filtered.slice(start, start + pageSize),
      total: filtered.length,
      page,
      pageSize,
      totalPages: filtered.length ? Math.ceil(filtered.length / pageSize) : 0,
    };
  },

  async get(id: string): Promise<KnowledgeDocument> {
    if (env.VITE_USE_MOCK_API) return mockDocumentApi.get(id);
    const { data } = await apiClient.get(`/documents/${id}`);
    return mapDocument(data);
  },

  async upload(
    file: File,
    title?: string,
    onProgress?: (percent: number) => void,
    options?: { department?: string; classification?: string },
  ): Promise<KnowledgeDocument> {
    if (env.VITE_USE_MOCK_API) {
      onProgress?.(100);
      return mockDocumentApi.upload(file, title);
    }
    const formData = new FormData();
    formData.append("file", file);
    if (options?.department) formData.append("department", options.department);
    if (options?.classification) formData.append("classification", options.classification);
    const { data } = await apiClient.post("/documents", formData, {
      headers: { "Content-Type": "multipart/form-data" },
      onUploadProgress: (event) => {
        if (event.total) onProgress?.(Math.round((event.loaded / event.total) * 100));
      },
    });
    return mapDocument(data);
  },

  async remove(id: string): Promise<void> {
    if (env.VITE_USE_MOCK_API) return mockDocumentApi.remove(id);
    await apiClient.delete(`/documents/${id}`);
  },
};
