import { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { chatApi } from "@/services/chat-api";
import { QUERY_KEYS } from "@/utils/env";
import type {
  AgentStatus,
  ChatMessage,
  ChatStreamEvent,
  Conversation,
  SourceCitation,
  ToolExecution,
} from "@/types";
import { useToast } from "@/components/ui/use-toast";

// ============================================
// Queries / mutations
// ============================================

export function useConversations() {
  return useQuery({
    queryKey: QUERY_KEYS.chat.conversations,
    queryFn: () => chatApi.listConversations(),
    staleTime: 10_000,
  });
}

export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: QUERY_KEYS.chat.conversation(id ?? ""),
    queryFn: () => chatApi.getConversation(id as string),
    enabled: !!id,
    staleTime: 10_000,
  });
}

export function useCreateConversation() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: (title?: string) => chatApi.createConversation({ title }),
    onSuccess: (conv) => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.chat.conversations });
      void navigate(`/chat/${conv.id}`);
    },
  });
}

export function useSubmitFeedback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ conversationId, messageId, feedback }: { conversationId: string; messageId: string; feedback: "up" | "down" }) =>
      chatApi.submitFeedback(conversationId, messageId, feedback),
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ["chat"] });
      void variables;
    },
  });
}

// ============================================
// Streaming chat state machine
// ============================================

export interface StreamingState {
  /** Current agent status — ONLY values received from the backend via SSE. */
  agentStatus: AgentStatus | null;
  /** Free-form detail accompanying the current status (tool name etc.). */
  statusDetail?: string;
  /** Partial assistant content accumulated from message_chunk events. */
  pendingContent: string;
  pendingSources: SourceCitation[];
  pendingConfidence?: number;
  pendingTools: ToolExecution[];
  isStreaming: boolean;
  error: string | null;
}

const INITIAL_STREAMING: StreamingState = {
  agentStatus: null,
  statusDetail: undefined,
  pendingContent: "",
  pendingSources: [],
  pendingConfidence: undefined,
  pendingTools: [],
  isStreaming: false,
  error: null,
};

/**
 * Drives one chat turn:
 *  1. POSTs the user message (which triggers generation server-side).
 *  2. Consumes SSE events and folds them into `streaming` state.
 *  3. On "done", invalidates the conversation query so the persisted
 *     messages (user + assistant) are refetched from the backend.
 *
 * Agent states shown in the UI come exclusively from backend events.
 */
export function useChatStream(conversationId: string | undefined) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [streaming, setStreaming] = useState<StreamingState>(INITIAL_STREAMING);
  const abortRef = useRef<AbortController | null>(null);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setStreaming((s) => ({ ...s, isStreaming: false }));
  }, []);

  const send = useCallback(
    async (content: string) => {
      if (!conversationId || !content.trim()) return;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setStreaming({ ...INITIAL_STREAMING, isStreaming: true });

      const handleEvent = (event: ChatStreamEvent) => {
        setStreaming((prev) => {
          switch (event.type) {
            case "status":
              return { ...prev, agentStatus: event.status, statusDetail: event.detail };
            case "message_chunk":
              return { ...prev, pendingContent: prev.pendingContent + event.content };
            case "sources":
              return { ...prev, pendingSources: event.sources };
            case "confidence":
              return { ...prev, pendingConfidence: event.confidence };
            case "tool_execution":
              return {
                ...prev,
                pendingTools: [
                  ...prev.pendingTools.filter((t) => t.id !== event.execution.id),
                  event.execution,
                ],
              };
            case "approval_request":
              return { ...prev, agentStatus: "waiting_for_approval", statusDetail: event.approval.operation };
            case "escalation":
              return { ...prev, agentStatus: "escalating_request", statusDetail: event.escalation.reason };
            case "error":
              return { ...prev, error: event.error, isStreaming: false };
            case "done":
              // Clear live content: the persisted assistant message replaces
              // it via refetch below — keeping pendingContent rendered the
              // same answer twice (once live, once persisted).
              return { ...prev, isStreaming: false, agentStatus: "completed", pendingContent: "", pendingSources: [], pendingConfidence: undefined };
            default:
              return prev;
          }
        });

        if (event.type === "done") {
          void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.chat.conversation(conversationId) });
          void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.chat.conversations });
          void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.approvals.pending });
        }
        if (event.type === "escalation" && event.escalation.escalated) {
          toast({
            title: "Request escalated",
            description: event.escalation.reason ?? "A support ticket was created for you.",
          });
        }
      };

      try {
        await chatApi.streamMessage(conversationId, content, handleEvent, controller.signal);
      } catch (err) {
        if ((err as Error)?.name !== "AbortError") {
          setStreaming((prev) => ({
            ...prev,
            error: err instanceof Error ? err.message : "Failed to send message",
            isStreaming: false,
          }));
        }
      } finally {
        // Ensure persisted messages are shown even if "done" was missed.
        void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.chat.conversation(conversationId) });
      }
    },
    [conversationId, queryClient, toast],
  );

  // Abort any in-flight stream when the conversation changes / unmounts.
  useEffect(() => {
    return () => abortRef.current?.abort();
  }, [conversationId]);

  return { streaming, send, stop };
}

/** Builds the live (in-flight) assistant message from streaming state. */
export function streamingToMessage(state: StreamingState, conversationId: string): ChatMessage | null {
  if (!state.isStreaming && !state.pendingContent) return null;
  return {
    id: "streaming-message",
    conversationId,
    role: "assistant",
    content: state.pendingContent,
    sources: state.pendingSources.length ? state.pendingSources : undefined,
    confidence: state.pendingConfidence,
    toolExecutions: state.pendingTools.length ? state.pendingTools : undefined,
    createdAt: new Date().toISOString(),
    isStreaming: state.isStreaming,
  };
}

export type { Conversation };
