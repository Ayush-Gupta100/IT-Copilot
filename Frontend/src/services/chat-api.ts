import apiClient, { getAccessToken, getRefreshToken } from "./api-client";
import { env } from "@/utils/env";
import { mockChatApi, mockStreamChat } from "./mock-api";
import { authApi } from "./auth-api";
import {
  backendData,
  mapBackendStreamEvents,
  mapConversation,
  mapMessage,
  toPaginatedResponse,
} from "./backend-adapters";
import type {
  ChatMessage,
  ChatStreamEvent,
  Conversation,
  CreateConversationPayload,
  PaginatedResponse,
} from "@/types";

function emitStreamData(raw: string, onEvent: (event: ChatStreamEvent) => void) {
  const dataText = raw.trim();
  if (!dataText) return;
  if (dataText === "[DONE]") {
    onEvent({ type: "done" });
    return;
  }
  try {
    const parsed = JSON.parse(dataText) as unknown;
    for (const event of mapBackendStreamEvents(parsed)) onEvent(event);
  } catch {
    return;
  }
}

async function streamError(response: Response): Promise<Error> {
  try {
    const payload = (await response.json()) as {
      error?: { message?: string } | string;
      message?: string;
    };
    const message =
      (typeof payload.error === "object" && payload.error?.message) ||
      (typeof payload.error === "string" && payload.error) ||
      payload.message ||
      `Chat stream failed (${response.status})`;
    return new Error(message);
  } catch {
    return new Error(`Chat stream failed (${response.status})`);
  }
}

function openLiveChatStream(
  conversationId: string,
  content: string,
  signal?: AbortSignal,
): Promise<Response> {
  const token = getAccessToken();
  const base = env.VITE_API_BASE_URL.replace(/\/$/, "");
  const params = new URLSearchParams({ query: content });
  return fetch(`${base}/chat/conversations/${conversationId}/stream?${params.toString()}`, {
    headers: {
      Accept: "text/event-stream",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    credentials: "omit",
    signal,
  });
}

async function consumeLiveChatStream(
  conversationId: string,
  content: string,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

  let response = await openLiveChatStream(conversationId, content, signal);
  if (response.status === 401 && getRefreshToken()) {
    try {
      await authApi.refresh();
      response = await openLiveChatStream(conversationId, content, signal);
    } catch {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    }
  }
  if (!response.ok) throw await streamError(response);
  if (!response.body) throw new Error("Chat stream response had no body");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processBlock = (block: string) => {
    const dataLines = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim());
    if (dataLines.length) emitStreamData(dataLines.join("\n"), onEvent);
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let separatorIndex = buffer.indexOf("\n\n");
      while (separatorIndex >= 0) {
        processBlock(buffer.slice(0, separatorIndex));
        buffer = buffer.slice(separatorIndex + 2);
        separatorIndex = buffer.indexOf("\n\n");
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) processBlock(buffer);
  } finally {
    reader.releaseLock();
  }
}

export function subscribeToChatStream(
  conversationId: string,
  onEvent: (event: ChatStreamEvent) => void,
  onError?: (error: Event | Error) => void,
  query?: string,
): () => void {
  if (env.VITE_USE_MOCK_API) return () => {};
  if (!query) {
    onError?.(new Error("A chat query is required to open the stream"));
    return () => {};
  }

  const controller = new AbortController();
  void consumeLiveChatStream(conversationId, query, onEvent, controller.signal).catch((error) => {
    if ((error as Error)?.name !== "AbortError") onError?.(error as Error);
  });
  return () => controller.abort();
}

export const chatApi = {
  async createConversation(payload?: CreateConversationPayload): Promise<Conversation> {
    if (env.VITE_USE_MOCK_API) return mockChatApi.createConversation(payload);
    const { data } = await apiClient.post("/chat/conversations", payload ?? {});
    return mapConversation(data);
  },

  async listConversations(): Promise<PaginatedResponse<Conversation>> {
    if (env.VITE_USE_MOCK_API) return mockChatApi.listConversations();
    const { data } = await apiClient.get("/chat/conversations", {
      params: { page: 1, per_page: 50 },
    });
    return toPaginatedResponse(data, mapConversation);
  },

  async getConversation(id: string): Promise<Conversation> {
    if (env.VITE_USE_MOCK_API) return mockChatApi.getConversation(id);
    const { data } = await apiClient.get(`/chat/conversations/${id}`);
    const conversation = mapConversation(data);

    const messages: ChatMessage[] = [];
    let page = 1;
    let totalPages = 1;
    while (page <= totalPages && page <= 10) {
      const messagesResponse = await apiClient.get(`/chat/conversations/${id}/messages`, {
        params: { page, per_page: 100 },
      });
      const messagesPage = toPaginatedResponse(messagesResponse.data, mapMessage);
      messages.push(...messagesPage.data);
      totalPages = messagesPage.totalPages;
      if (!messagesPage.totalPages) break;
      page += 1;
    }

    conversation.messages = messages;
    conversation.messageCount = messages.length;
    return conversation;
  },

  async sendMessage(conversationId: string, content: string): Promise<ChatMessage> {
    if (env.VITE_USE_MOCK_API) return mockChatApi.sendMessage(conversationId, content);
    const { data } = await apiClient.post(`/chat/conversations/${conversationId}/messages`, { content });
    const payload = backendData<Record<string, unknown>>(data);
    if (payload.assistant_message) return mapMessage(payload.assistant_message);
    return mapMessage(payload.user_message);
  },

  async streamMessage(
    conversationId: string,
    content: string,
    onEvent: (event: ChatStreamEvent) => void,
    signal?: AbortSignal,
  ): Promise<void> {
    if (env.VITE_USE_MOCK_API) {
      await mockChatApi.sendMessage(conversationId, content);
      await mockStreamChat(conversationId, content, onEvent, signal);
      return;
    }
    await consumeLiveChatStream(conversationId, content, onEvent, signal);
  },

  async submitFeedback(
    conversationId: string,
    messageId: string,
    feedback: "up" | "down",
  ): Promise<void> {
    if (env.VITE_USE_MOCK_API) return mockChatApi.submitFeedback(messageId, feedback);
    await apiClient.post(`/chat/conversations/${conversationId}/messages/${messageId}/feedback`, {
      rating: feedback === "up" ? 5 : 1,
    });
  },
};
