import type {
  AgentProgressEvent,
  AgentStatus,
  AnalyticsOverview,
  Approval,
  AuditLog,
  ChatMessage,
  ChatStreamEvent,
  Conversation,
  KnowledgeDocument,
  LoginResponse,
  PaginatedResponse,
  QueryParams,
  SourceCitation,
  Ticket,
  TicketPriority,
  TicketStatus,
  User,
  UserRole,
} from "@/types";

type UnknownRecord = Record<string, unknown>;

const ROLE_TO_FRONTEND: Record<string, UserRole> = {
  EMPLOYEE: "user",
  USER: "user",
  IT_ENGINEER: "engineer",
  ENGINEER: "engineer",
  ADMIN: "admin",
};

const ROLE_TO_BACKEND: Record<UserRole, string> = {
  user: "EMPLOYEE",
  engineer: "IT_ENGINEER",
  admin: "ADMIN",
};

const TICKET_TRANSITIONS: Record<string, string[]> = {
  OPEN: ["ASSIGNED", "IN_PROGRESS", "CLOSED"],
  ASSIGNED: ["IN_PROGRESS", "OPEN", "CLOSED"],
  IN_PROGRESS: ["PENDING_APPROVAL", "RESOLVED", "OPEN"],
  PENDING_APPROVAL: ["IN_PROGRESS", "RESOLVED"],
  RESOLVED: ["CLOSED", "IN_PROGRESS"],
  CLOSED: [],
};

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function recordOf(value: unknown): UnknownRecord {
  return isRecord(value) ? value : {};
}

function firstString(record: UnknownRecord, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.length > 0) return value;
  }
  return "";
}

function optionalString(record: UnknownRecord, keys: string[]): string | undefined {
  const value = firstString(record, keys);
  return value || undefined;
}

function firstNumber(record: UnknownRecord, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
  }
  return undefined;
}

function firstBoolean(record: UnknownRecord, keys: string[], fallback: boolean): boolean {
  for (const key of keys) {
    if (typeof record[key] === "boolean") return record[key];
  }
  return fallback;
}

function firstArray(record: UnknownRecord, keys: string[]): unknown[] {
  for (const key of keys) {
    if (Array.isArray(record[key])) return record[key];
  }
  return [];
}

function countValue(counts: Record<string, number>, key: string): number {
  return counts[key] ?? 0;
}

export function backendData<T>(payload: unknown): T {
  if (isRecord(payload) && "data" in payload && payload.data !== undefined) {
    return payload.data as T;
  }
  return payload as T;
}

export function toBackendPageParams(params?: QueryParams): { page: number; per_page: number } {
  return {
    page: params?.page ?? 1,
    per_page: params?.pageSize ?? 20,
  };
}

export function toPaginatedResponse<T>(
  payload: unknown,
  mapper: (item: unknown, index: number) => T,
): PaginatedResponse<T> {
  const data = backendData<unknown>(payload);
  if (Array.isArray(data)) {
    const items = data.map(mapper);
    return { data: items, total: items.length, page: 1, pageSize: items.length, totalPages: items.length ? 1 : 0 };
  }

  const record = recordOf(data);
  const rawItems = firstArray(record, ["items", "data"]);
  const items = rawItems.map(mapper);
  const total = firstNumber(record, ["total"]) ?? items.length;
  const page = firstNumber(record, ["page"]) ?? 1;
  const pageSize = firstNumber(record, ["per_page", "perPage", "pageSize", "page_size"]) ?? items.length;
  const totalPages =
    firstNumber(record, ["pages", "totalPages", "total_pages"]) ??
    (pageSize > 0 ? Math.ceil(total / pageSize) : 0);

  return { data: items, total, page, pageSize, totalPages };
}

export function mapRole(value: unknown): UserRole {
  if (typeof value !== "string") return "user";
  return ROLE_TO_FRONTEND[value.toUpperCase()] ?? "user";
}

export function toBackendRole(role: UserRole): string {
  return ROLE_TO_BACKEND[role];
}

export function mapUser(raw: unknown): User {
  const record = recordOf(raw);
  return {
    id: firstString(record, ["id"]),
    email: firstString(record, ["email"]),
    name: firstString(record, ["name", "full_name", "fullName"]),
    role: mapRole(record.role),
    department: optionalString(record, ["department"]),
    avatarUrl: optionalString(record, ["avatarUrl", "avatar_url"]),
    isActive: firstBoolean(record, ["isActive", "is_active"], true),
    createdAt: firstString(record, ["createdAt", "created_at"]),
  };
}

export function mapAuthResponse(raw: unknown): LoginResponse {
  const record = recordOf(backendData<unknown>(raw));
  return {
    user: mapUser(record.user),
    tokens: {
      accessToken: firstString(record, ["accessToken", "access_token"]),
      refreshToken: optionalString(record, ["refreshToken", "refresh_token"]),
      expiresIn: firstNumber(record, ["expiresIn", "expires_in"]),
    },
  };
}

export function mapCitation(raw: unknown, index = 0): SourceCitation {
  const record = recordOf(raw);
  const documentId = optionalString(record, ["documentId", "document_id"]);
  const filename = optionalString(record, ["filename", "fileName", "file_name"]);
  const title =
    optionalString(record, ["title", "documentTitle", "document_title"]) ??
    filename?.replace(/\.[^.]+$/, "") ??
    "Knowledge document";
  return {
    id: firstString(record, ["id", "chunk_id", "chunkId"]) || documentId || `citation-${index}`,
    documentId,
    title,
    excerpt: optionalString(record, ["excerpt", "content", "text", "chunk_text", "chunkText"]),
    score: firstNumber(record, ["score", "relevance_score", "relevanceScore", "similarity"]),
    page: firstNumber(record, ["page"]),
    url: optionalString(record, ["url"]),
  };
}

export function mapCitations(values: unknown): SourceCitation[] {
  if (!Array.isArray(values)) return [];
  return values.map(mapCitation);
}

export function mapMessage(raw: unknown): ChatMessage {
  const record = recordOf(raw);
  const metadata = recordOf(record.metadata ?? record.message_metadata ?? record.messageMetadata);
  const citations = firstArray(metadata, ["citations"]);
  const sources = mapCitations(citations.length ? citations : firstArray(record, ["citations", "sources"]));
  const roleValue = firstString(record, ["role"]).toUpperCase();
  const role: ChatMessage["role"] =
    roleValue === "USER" ? "user" : roleValue === "SYSTEM" ? "system" : roleValue === "TOOL" ? "tool" : "assistant";
  return {
    id: firstString(record, ["id"]),
    conversationId: firstString(record, ["conversationId", "conversation_id"]),
    role,
    content: firstString(record, ["content"]),
    sources: sources.length ? sources : undefined,
    confidence:
      firstNumber(record, ["confidence", "confidence_score", "confidenceScore"]) ??
      firstNumber(metadata, ["confidence", "confidence_score", "confidenceScore"]),
    createdAt: firstString(record, ["createdAt", "created_at"]),
  };
}

export function mapConversation(raw: unknown): Conversation {
  const record = recordOf(raw);
  const messagesValue = record.messages;
  return {
    id: firstString(record, ["id"]),
    title: firstString(record, ["title"]) || "New conversation",
    userId: firstString(record, ["userId", "user_id"]),
    createdAt: firstString(record, ["createdAt", "created_at"]),
    updatedAt: firstString(record, ["updatedAt", "updated_at"]),
    messages: Array.isArray(messagesValue) ? messagesValue.map(mapMessage) : undefined,
  };
}

export function mapTicketStatus(value: unknown): TicketStatus {
  switch (typeof value === "string" ? value.toUpperCase() : "") {
    case "OPEN":
      return "open";
    case "ASSIGNED":
    case "IN_PROGRESS":
      return "in_progress";
    case "RESOLVED":
      return "resolved";
    case "CLOSED":
      return "closed";
    case "PENDING_APPROVAL":
      return "escalated";
    default:
      return "open";
  }
}

export function toBackendTicketStatus(status: TicketStatus): string {
  switch (status) {
    case "open":
      return "OPEN";
    case "in_progress":
      return "IN_PROGRESS";
    case "resolved":
      return "RESOLVED";
    case "closed":
      return "CLOSED";
    case "escalated":
      return "PENDING_APPROVAL";
  }
}

export function backendTicketStatus(raw: unknown): string {
  const status = firstString(recordOf(raw), ["status"]).toUpperCase();
  return ["OPEN", "ASSIGNED", "IN_PROGRESS", "PENDING_APPROVAL", "RESOLVED", "CLOSED"].includes(status)
    ? status
    : "OPEN";
}

export function backendTicketAssignee(raw: unknown): string | null {
  const value = optionalString(recordOf(raw), ["assigned_to", "assignedTo"]);
  return value ?? null;
}

export function ticketStatusPath(from: string, to: string): string[] {
  if (from === to) return [];
  const queue: Array<{ status: string; path: string[] }> = [{ status: from, path: [] }];
  const visited = new Set([from]);
  while (queue.length > 0) {
    const current = queue.shift();
    if (!current) break;
    for (const next of TICKET_TRANSITIONS[current.status] ?? []) {
      if (visited.has(next)) continue;
      const path = [...current.path, next];
      if (next === to) return path;
      visited.add(next);
      queue.push({ status: next, path });
    }
  }
  return [];
}

function mapTicketPriority(value: unknown): TicketPriority {
  const priority = typeof value === "string" ? value.toLowerCase() : "";
  return priority === "low" || priority === "high" || priority === "critical" ? priority : "medium";
}

export function toBackendTicketPriority(priority: TicketPriority): string {
  return priority.toUpperCase();
}

export function mapTicket(raw: unknown): Ticket {
  const record = recordOf(raw);
  return {
    id: firstString(record, ["id"]),
    title: firstString(record, ["title"]),
    description: firstString(record, ["description"]),
    status: mapTicketStatus(record.status),
    priority: mapTicketPriority(record.priority),
    createdBy: firstString(record, ["createdBy", "created_by"]),
    createdByName: optionalString(record, ["createdByName", "created_by_name", "creator_name"]),
    assignedTo: optionalString(record, ["assignedTo", "assigned_to"]) ?? null,
    assignedToName: optionalString(record, ["assignedToName", "assigned_to_name", "assignee_name"]) ?? null,
    department: optionalString(record, ["department"]),
    tags: Array.isArray(record.tags) ? record.tags.filter((tag): tag is string => typeof tag === "string") : undefined,
    resolutionNotes: optionalString(record, ["resolutionNotes", "resolution_notes", "resolution_note"]) ?? null,
    createdAt: firstString(record, ["createdAt", "created_at"]),
    updatedAt: firstString(record, ["updatedAt", "updated_at"]),
  };
}

function mapDocumentStatus(value: unknown): KnowledgeDocument["status"] {
  switch (typeof value === "string" ? value.toUpperCase() : "") {
    case "READY":
      return "indexed";
    case "FAILED":
    case "REJECTED":
      return "failed";
    case "PENDING":
      return "uploaded";
    default:
      return "processing";
  }
}

export function mapDocument(raw: unknown): KnowledgeDocument {
  const record = recordOf(raw);
  const fileName = firstString(record, ["fileName", "filename", "file_name"]);
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const fileType: KnowledgeDocument["fileType"] =
    extension === "pdf" || extension === "docx" || extension === "txt" || extension === "md" ? extension : "other";
  const classification = firstString(record, ["classification"]).toUpperCase();
  const status = mapDocumentStatus(record.processing_status ?? record.processingStatus ?? record.status);
  return {
    id: firstString(record, ["id"]),
    title: optionalString(record, ["title"]) ?? fileName.replace(/\.[^.]+$/, "") ?? "Untitled document",
    fileName,
    fileType,
    fileSize: firstNumber(record, ["fileSize", "file_size"]) ?? 0,
    status,
    indexingProgress: firstNumber(record, ["indexingProgress", "indexing_progress"]) ?? (status === "indexed" ? 100 : 0),
    uploadedBy: firstString(record, ["uploadedBy", "uploaded_by"]),
    uploadedByName: optionalString(record, ["uploadedByName", "uploaded_by_name", "uploader_name"]),
    permission:
      classification === "PUBLIC"
        ? "public"
        : classification === "CONFIDENTIAL" || classification === "RESTRICTED"
          ? "private"
          : firstString(record, ["permission"]).toLowerCase() === "public"
            ? "public"
            : "department",
    department: optionalString(record, ["department"]),
    chunkCount: firstNumber(record, ["chunkCount", "chunk_count"]),
    createdAt: firstString(record, ["createdAt", "created_at"]),
    updatedAt: firstString(record, ["updatedAt", "updated_at"]),
  };
}

function mapApprovalStatus(value: unknown): Approval["status"] {
  switch (typeof value === "string" ? value.toUpperCase() : "") {
    case "PENDING":
      return "pending";
    case "APPROVED":
    case "EXECUTED":
      return "approved";
    case "REJECTED":
    case "FAILED":
      return "rejected";
    default:
      return "expired";
  }
}

export function toBackendApprovalStatus(status: string): string {
  switch (status.toLowerCase()) {
    case "pending":
      return "PENDING";
    case "approved":
      return "EXECUTED";
    case "rejected":
      return "REJECTED";
    case "executed":
      return "EXECUTED";
    case "failed":
      return "FAILED";
    default:
      return status.toUpperCase();
  }
}

export function mapApproval(raw: unknown): Approval {
  const record = recordOf(raw);
  const args = recordOf(record.action_arguments ?? record.requestedArguments ?? record.arguments);
  return {
    id: firstString(record, ["id"]),
    operation: firstString(record, ["operation", "requested_action", "requestedAction", "action"]),
    description:
      optionalString(record, ["description"]) ??
      optionalString(args, ["description", "title", "message", "reason"]),
    riskLevel: mapTicketPriority(record.risk_level ?? record.riskLevel) as Approval["riskLevel"],
    status: mapApprovalStatus(record.status),
    requestedBy: firstString(record, ["requestedBy", "user_id", "userId", "requester_id"]),
    requestedByName: optionalString(record, ["requestedByName", "requested_by_name", "requester_name"]),
    requestedArguments: args,
    conversationId: optionalString(record, ["conversationId", "conversation_id"]) ?? null,
    reviewedBy: optionalString(record, ["reviewedBy", "approved_by", "approvedBy"]) ?? null,
    reviewedByName: optionalString(record, ["reviewedByName", "reviewed_by_name", "approver_name"]) ?? null,
    reviewedAt: optionalString(record, ["reviewedAt", "decided_at", "reviewed_at"]) ?? null,
    rejectionReason: optionalString(record, ["rejectionReason", "decision_reason", "rejection_reason"]) ?? null,
    createdAt: firstString(record, ["createdAt", "created_at"]),
  };
}

export function mapAuditLog(raw: unknown): AuditLog {
  const record = recordOf(raw);
  const details = recordOf(record.details ?? record.metadata ?? record.audit_metadata);
  return {
    id: firstString(record, ["id"]),
    actorId: optionalString(record, ["actorId", "actor_id"]) ?? null,
    actorEmail: optionalString(record, ["actorEmail", "actor_email"]) ?? null,
    action: firstString(record, ["action", "event_type", "eventType"]),
    resource:
      optionalString(record, ["resource", "resource_id", "resourceId"]) ??
      optionalString(record, ["resource_type", "resourceType"]),
    details,
    ipAddress: optionalString(record, ["ipAddress", "ip_address"]) ?? null,
    createdAt: firstString(record, ["createdAt", "created_at"]),
  };
}

function countRecord(value: unknown): Record<string, number> {
  const record = recordOf(value);
  const counts: Record<string, number> = {};
  for (const [key, count] of Object.entries(record)) {
    if (typeof count === "number" && Number.isFinite(count)) counts[key.toUpperCase()] = count;
  }
  return counts;
}

export function mapAnalytics(
  raw: unknown,
  extras: { agentMetrics?: unknown; recentTickets?: Ticket[] } = {},
): AnalyticsOverview {
  const record = recordOf(backendData<unknown>(raw));
  const ticketsByStatus = countRecord(record.tickets_by_status ?? record.ticketsByStatus);
  const ticketsByPriority = countRecord(record.tickets_by_priority ?? record.ticketsByPriority);
  const approvalsByStatus = countRecord(record.approvals_by_status ?? record.approvalsByStatus);
  const totalTickets = Object.values(ticketsByStatus).reduce((sum, count) => sum + count, 0);
  const resolvedTickets = countValue(ticketsByStatus, "RESOLVED") + countValue(ticketsByStatus, "CLOSED");
  const metrics = recordOf(extras.agentMetrics);
  const actionsByStatus = countRecord(metrics.actions_by_status ?? metrics.actionsByStatus);
  const toolTotal = Object.values(actionsByStatus).reduce((sum, count) => sum + count, 0);
  const recentTickets = extras.recentTickets ?? [];

  return {
    totalTickets,
    openTickets: countValue(ticketsByStatus, "OPEN"),
    resolvedTickets,
    pendingApprovals: firstNumber(record, ["pendingApprovals", "pending_approvals"]) ?? countValue(approvalsByStatus, "PENDING"),
    aiInteractions: firstNumber(record, ["aiInteractions", "ai_interactions", "messages_total", "conversations_total"]) ?? 0,
    priorityDistribution: {
      low: countValue(ticketsByPriority, "LOW"),
      medium: countValue(ticketsByPriority, "MEDIUM"),
      high: countValue(ticketsByPriority, "HIGH"),
      critical: countValue(ticketsByPriority, "CRITICAL"),
    },
    toolExecutions: {
      total: toolTotal,
      succeeded: countValue(actionsByStatus, "SUCCEEDED"),
      failed: countValue(actionsByStatus, "FAILED") + countValue(actionsByStatus, "DENIED"),
    },
    recentActivity: recentTickets.map((ticket) => ({
      id: `ticket-${ticket.id}`,
      type: "ticket" as const,
      description: ticket.title,
      actor: ticket.createdByName,
      createdAt: ticket.createdAt,
    })),
    recentTickets,
  };
}

function mapStreamStatus(value: unknown): AgentProgressEvent | null {
  if (typeof value !== "string") return null;
  const normalized = value.toLowerCase();
  const allowed = [
    "understanding_request",
    "searching_knowledge_base",
    "retrieving_documents",
    "generating_response",
    "waiting_for_approval",
    "executing_operation",
    "escalating_request",
    "idle",
    "completed",
    "failed",
  ];
  return {
    type: "status",
    status: allowed.includes(normalized) ? (normalized as AgentStatus) : "generating_response",
    timestamp: new Date().toISOString(),
  };
}

export function mapBackendStreamEvents(raw: unknown): ChatStreamEvent[] {
  const record = recordOf(raw);
  const type = firstString(record, ["type", "event"]).toLowerCase();
  const events: ChatStreamEvent[] = [];

  if (type === "token" || type === "delta" || type === "content" || type === "message_chunk") {
    const content = firstString(record, ["content", "text", "delta", "message"]);
    if (content) events.push({ type: "message_chunk", content, messageId: optionalString(record, ["messageId", "message_id", "id"]) });
    return events;
  }

  if (type === "user_message") return events;

  if (type === "sources") {
    const sources = mapCitations(firstArray(record, ["sources", "citations"]));
    if (sources.length) events.push({ type: "sources", sources });
    return events;
  }

  if (type === "confidence") {
    const confidence = firstNumber(record, ["confidence", "confidence_score", "confidenceScore"]);
    if (confidence !== undefined) events.push({ type: "confidence", confidence });
    return events;
  }

  if (type === "status") {
    const event = mapStreamStatus(record.status ?? record.agent_status ?? record.detail);
    if (event) {
      const detail = optionalString(record, ["detail", "message", "tool", "operation"]);
      events.push(detail ? { ...event, detail } : event);
    }
    return events;
  }

  if (type === "error") {
    events.push({
      type: "error",
      error: firstString(record, ["error", "message"]) || "The assistant stream failed.",
    });
    return events;
  }

  if (type === "done") {
    const sources = mapCitations(firstArray(record, ["sources", "citations"]));
    if (sources.length) events.push({ type: "sources", sources });

    const confidence = firstNumber(record, ["confidence", "confidence_score", "confidenceScore"]);
    if (confidence !== undefined) events.push({ type: "confidence", confidence });

    const suggested = recordOf(record.suggested_action ?? record.suggestedAction);
    const operation = optionalString(suggested, ["action", "operation"]);
    if (operation) {
      if (operation === "create_ticket") {
        events.push({
          type: "status",
          status: "waiting_for_approval",
          detail: operation,
          timestamp: new Date().toISOString(),
        });
      } else {
        events.push({
          type: "status",
          status: "waiting_for_approval",
          detail: operation,
          timestamp: new Date().toISOString(),
        });
      }
    } else if (record.agent_status === "APPROVAL_REQUIRED") {
      events.push({ type: "status", status: "waiting_for_approval", timestamp: new Date().toISOString() });
    }

    events.push({ type: "done", messageId: optionalString(record, ["messageId", "message_id", "id"]) });
    return events;
  }

  return events;
}
