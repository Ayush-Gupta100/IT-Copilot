import { z } from "zod";

// ============================================
// Environment configuration (documented in .env.example)
// ============================================

const envSchema = z.object({
  VITE_API_BASE_URL: z.string().min(1, "VITE_API_BASE_URL is required"),
  VITE_APP_NAME: z.string().default("IT Copilot"),
  VITE_APP_URL: z.string().default("http://localhost:3000"),
  VITE_USE_MOCK_API: z
    .string()
    .default("false")
    .transform((v) => v === "true"),
  VITE_SSE_ENABLED: z
    .string()
    .default("true")
    .transform((v) => v !== "false"),
  VITE_DEFAULT_PAGE_SIZE: z.coerce.number().int().positive().default(20),
  VITE_MAX_FILE_SIZE_MB: z.coerce.number().positive().default(20),
  VITE_ALLOWED_FILE_TYPES: z
    .string()
    .default("pdf,txt,md,docx")
    .transform((v) => v.split(",").map((s) => s.trim().toLowerCase())),
});

const parsed = envSchema.safeParse(import.meta.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Invalid environment variables:", parsed.error.format());
  throw new Error("Invalid environment configuration. See .env.example.");
}

export const env = parsed.data;

// ============================================
// Constants
// ============================================

export const TOKEN_STORAGE_KEY = {
  ACCESS: "itcopilot_access_token",
  REFRESH: "itcopilot_refresh_token",
  USER: "itcopilot_user",
} as const;

export const QUERY_KEYS = {
  auth: {
    me: ["auth", "me"] as const,
  },
  chat: {
    conversations: ["chat", "conversations"] as const,
    conversation: (id: string) => ["chat", "conversations", id] as const,
    messages: (id: string) => ["chat", "messages", id] as const,
  },
  documents: {
    list: (params?: unknown) => ["documents", params] as const,
    detail: (id: string) => ["documents", id] as const,
  },
  tickets: {
    list: (params?: unknown) => ["tickets", params] as const,
    detail: (id: string) => ["tickets", id] as const,
  },
  approvals: {
    list: (params?: unknown) => ["approvals", params] as const,
    pending: ["approvals", "pending"] as const,
    history: ["approvals", "history"] as const,
  },
  analytics: ["admin", "analytics"] as const,
  auditLogs: (params?: unknown) => ["admin", "audit-logs", params] as const,
  dashboard: ["dashboard"] as const,
} as const;

export const ROUTES = {
  LOGIN: "/login",
  REGISTER: "/register",
  FORGOT_PASSWORD: "/forgot-password",
  DASHBOARD: "/dashboard",
  CHAT: "/chat",
  CHAT_CONVERSATION: "/chat/:conversationId",
  KNOWLEDGE_BASE: "/knowledge-base",
  TICKETS: "/tickets",
  TICKET_DETAIL: "/tickets/:ticketId",
  APPROVALS: "/approvals",
  ANALYTICS: "/analytics",
  ADMIN_USERS: "/admin/users",
  ADMIN_ROLES: "/admin/roles",
  ADMIN_PERMISSIONS: "/admin/permissions",
  ADMIN_AUDIT: "/admin/audit-logs",
  ADMIN_CONFIG: "/admin/config",
  SETTINGS: "/settings",
  NOT_FOUND: "/404",
} as const;

export const AGENT_STATUS_LABELS: Record<string, string> = {
  understanding_request: "Understanding request…",
  searching_knowledge_base: "Searching knowledge base…",
  retrieving_documents: "Retrieving documents…",
  generating_response: "Generating response…",
  waiting_for_approval: "Waiting for approval…",
  executing_operation: "Executing operation…",
  escalating_request: "Escalating request…",
  idle: "Idle",
  completed: "Completed",
  failed: "Failed",
};
