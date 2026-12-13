/**
 * Mock API adapter — clearly separated temporary development adapter.
 *
 * Used ONLY when VITE_USE_MOCK_API=true (backend not yet available).
 * It implements the exact same contract as the real backend endpoints
 * specified in the project brief, so swapping to the live backend is a
 * single env-flag change. No component imports this module directly —
 * all access goes through src/services/*-api.ts.
 *
 * When the real backend is available, set VITE_USE_MOCK_API=false and
 * delete this file.
 */
import { v4 as uuid } from "uuid";
import type {
  AnalyticsOverview,
  Approval,
  AuditLog,
  ChatMessage,
  ChatStreamEvent,
  Conversation,
  CreateTicketPayload,
  KnowledgeDocument,
  LoginPayload,
  RegisterPayload,
  SourceCitation,
  Ticket,
  UpdateTicketPayload,
  User,
  LoginResponse,
} from "@/types";
import { ApiClientError } from "./api-client";

// ============================================
// Fixtures
// ============================================

const NOW = new Date().toISOString();
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

export const MOCK_USERS: User[] = [
  { id: "u-admin", email: "admin@company.com", name: "Ava Admin", role: "admin", department: "IT", isActive: true, createdAt: NOW },
  { id: "u-engineer", email: "engineer@company.com", name: "Evan Engineer", role: "engineer", department: "IT Support", isActive: true, createdAt: NOW },
  { id: "u-user", email: "jane.employee@company.com", name: "Jane Employee", role: "user", department: "Finance", isActive: true, createdAt: NOW },
];

let documents: KnowledgeDocument[] = [
  { id: "doc-1", title: "VPN Setup Guide", fileName: "vpn-setup-guide.pdf", fileType: "pdf", fileSize: 248320, status: "indexed", indexingProgress: 100, uploadedBy: "u-engineer", uploadedByName: "Evan Engineer", permission: "public", chunkCount: 42, createdAt: hoursAgo(72), updatedAt: hoursAgo(72) },
  { id: "doc-2", title: "Password Reset Policy", fileName: "password-reset-policy.docx", fileType: "docx", fileSize: 68412, status: "indexed", indexingProgress: 100, uploadedBy: "u-engineer", uploadedByName: "Evan Engineer", permission: "public", chunkCount: 18, createdAt: hoursAgo(48), updatedAt: hoursAgo(48) },
  { id: "doc-3", title: "Network Troubleshooting Runbook", fileName: "network-runbook.txt", fileType: "txt", fileSize: 31204, status: "processing", indexingProgress: 64, uploadedBy: "u-admin", uploadedByName: "Ava Admin", permission: "department", department: "IT", chunkCount: 0, createdAt: hoursAgo(1), updatedAt: hoursAgo(1) },
];

let tickets: Ticket[] = [
  { id: "t-1", title: "VPN disconnects every 10 minutes", description: "The corporate VPN drops intermittently since the gateway upgrade.", status: "open", priority: "high", createdBy: "u-user", createdByName: "Jane Employee", department: "Finance", tags: ["vpn", "network"], createdAt: hoursAgo(5), updatedAt: hoursAgo(5) },
  { id: "t-2", title: "Outlook not syncing mailbox", description: "Emails stop arriving after ~30 minutes of use.", status: "in_progress", priority: "medium", createdBy: "u-user", createdByName: "Jane Employee", assignedTo: "u-engineer", assignedToName: "Evan Engineer", department: "Finance", createdAt: hoursAgo(26), updatedAt: hoursAgo(3) },
  { id: "t-3", title: "Laptop battery swelling", description: "Battery bulging on Dell Latitude 5420 issued to Finance.", status: "open", priority: "critical", createdBy: "u-user", createdByName: "Jane Employee", department: "Finance", tags: ["hardware"], createdAt: hoursAgo(2), updatedAt: hoursAgo(2) },
  { id: "t-4", title: "Request access to Jira project", description: "Need contributor role on ITOPS project board.", status: "resolved", priority: "low", createdBy: "u-user", createdByName: "Jane Employee", assignedTo: "u-engineer", assignedToName: "Evan Engineer", resolutionNotes: "Access granted by workspace admin.", createdAt: hoursAgo(50), updatedAt: hoursAgo(28) },
];

let approvals: Approval[] = [
  { id: "ap-1", operation: "restart_service", description: "Restart the production auth-gateway service to apply config changes.", riskLevel: "high", status: "pending", requestedBy: "u-user", requestedByName: "Jane Employee", requestedArguments: { service: "auth-gateway", environment: "production", reason: "Apply updated TLS certificates" }, conversationId: null, createdAt: hoursAgo(1) },
  { id: "ap-2", operation: "reset_user_password", description: "Reset password for jane.employee@company.com and force password change.", riskLevel: "medium", status: "pending", requestedBy: "u-engineer", requestedByName: "Evan Engineer", requestedArguments: { targetUser: "jane.employee@company.com" }, createdAt: hoursAgo(3) },
  { id: "ap-3", operation: "deploy_configuration", description: "Deploy firewall rule change to edge router.", riskLevel: "critical", status: "pending", requestedBy: "u-user", requestedByName: "Jane Employee", requestedArguments: { device: "edge-router-01", change: "allow 443 from office subnet" }, createdAt: hoursAgo(6) },
  { id: "ap-4", operation: "restart_service", description: "Restart print spooler on floor-3 printer.", riskLevel: "low", status: "approved", requestedBy: "u-user", requestedByName: "Jane Employee", requestedArguments: { service: "print-spooler", device: "printer-f3-02" }, reviewedBy: "u-engineer", reviewedByName: "Evan Engineer", reviewedAt: hoursAgo(4), createdAt: hoursAgo(5) },
];

const mockSources: SourceCitation[] = [
  { id: "src-1", documentId: "doc-1", title: "VPN Setup Guide", excerpt: "If the VPN disconnects repeatedly, clear the saved profile and re-import the company configuration, then re-authenticate with MFA.", score: 0.92, page: 3 },
  { id: "src-2", documentId: "doc-3", title: "Network Troubleshooting Runbook", excerpt: "Check gateway health and MTU settings when tunnels drop under load.", score: 0.78, page: 5 },
];

let conversations: Conversation[] = [
  { id: "c-1", title: "VPN keeps disconnecting", userId: "u-user", createdAt: hoursAgo(26), updatedAt: hoursAgo(26), messages: [
    { id: "m-1", conversationId: "c-1", role: "user", content: "My VPN disconnects every 10 minutes. How do I fix it?", createdAt: hoursAgo(26) },
    { id: "m-2", conversationId: "c-1", role: "assistant", content: "Let’s fix the repeated disconnections:\n\n1. Open the VPN client and remove the saved profile.\n2. Re-import the latest company configuration from the IT portal.\n3. Re-authenticate with MFA.\n\nIf it still drops, check whether the gateway MTU is set to 1400 (see runbook).", sources: mockSources, confidence: 0.89, createdAt: hoursAgo(26) },
  ] },
  { id: "c-2", title: "Reset my password", userId: "u-user", createdAt: hoursAgo(50), updatedAt: hoursAgo(50), messages: [
    { id: "m-3", conversationId: "c-2", role: "user", content: "I forgot my domain password.", createdAt: hoursAgo(50) },
    { id: "m-4", conversationId: "c-2", role: "assistant", content: "You can reset it yourself:\n\n1. Press `Ctrl+Alt+Del` and choose **Change a password**.\n2. Or visit the self-service portal and verify with MFA.\n\nIf you’re locked out after 5 attempts, I can raise a ticket for you.", sources: [mockSources[1]], confidence: 0.94, createdAt: hoursAgo(50) },
  ] },
];

const auditLogs: AuditLog[] = [
  { id: "a-1", actorEmail: "jane.employee@company.com", action: "ticket.created", resource: "t-3", ipAddress: "10.0.4.21", createdAt: hoursAgo(2) },
  { id: "a-2", actorEmail: "evan@company.com", action: "approval.approved", resource: "ap-4", ipAddress: "10.0.4.8", createdAt: hoursAgo(4) },
  { id: "a-3", actorEmail: "admin@company.com", action: "document.uploaded", resource: "doc-3", ipAddress: "10.0.4.2", createdAt: hoursAgo(1) },
];

function delay(ms = 250) {
  return new Promise((r) => setTimeout(r, ms));
}

function paginate<T>(items: T[], page = 1, pageSize = 20) {
  const total = items.length;
  const start = (page - 1) * pageSize;
  return {
    data: items.slice(start, start + pageSize),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

const ACCESS = "mock-access-token";

// ============================================
// Auth
// ============================================

export const mockAuthApi = {
  async login(payload: LoginPayload): Promise<LoginResponse> {
    await delay();
    const user = MOCK_USERS.find((u) => u.email === payload.email);
    if (!user || payload.password.length < 1) {
      throw new ApiClientError("Invalid email or password", 401, "INVALID_CREDENTIALS");
    }
    return { user, tokens: { accessToken: ACCESS, refreshToken: "mock-refresh-token", expiresIn: 3600 } };
  },
  async register(payload: RegisterPayload): Promise<LoginResponse> {
    await delay();
    const user: User = {
      id: uuid(),
      email: payload.email,
      name: payload.name,
      role: "user",
      department: payload.department,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    MOCK_USERS.push(user);
    return { user, tokens: { accessToken: ACCESS, refreshToken: "mock-refresh-token", expiresIn: 3600 } };
  },
  async forgotPassword(_payload: { email: string }): Promise<{ sent: boolean }> {
    await delay();
    return { sent: true };
  },
  async me(): Promise<User> {
    await delay(120);
    return MOCK_USERS[2];
  },
  async logout(): Promise<void> {
    await delay(100);
  },
  async refresh(): Promise<{ accessToken: string }> {
    await delay(120);
    return { accessToken: ACCESS };
  },
};

// ============================================
// Chat
// ============================================

/** Simulates the SSE stream: status → sources → chunks → done */
export async function mockStreamChat(
  conversationId: string,
  content: string,
  onEvent: (event: ChatStreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const push = (e: ChatStreamEvent) => {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
    onEvent(e);
  };
  const sleep = (ms: number) =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, ms);
      signal?.addEventListener("abort", () => { clearTimeout(t); reject(new DOMException("Aborted", "AbortError")); }, { once: true });
    });

  const lower = content.toLowerCase();
  const needsApproval = lower.includes("restart") || lower.includes("password reset for");
  const answer = needsApproval
    ? "Restarting a production service is a sensitive operation, so I’ve created an approval request. An IT engineer will review it shortly — you’ll be notified here once it’s approved and executed."
    : "Based on the knowledge base, here’s what to try:\n\n1. Remove and re-import your VPN profile.\n2. Re-authenticate with MFA.\n3. If tunnelling still drops under load, verify the gateway MTU is **1400**.\n\n```powershell\n# Quick check from an elevated shell\nGet-NetAdapter | Format-Table Name, Status\n```\n\nIf the issue persists, I can escalate this to a support ticket.";

  push({ type: "status", status: "understanding_request", timestamp: new Date().toISOString() });
  await sleep(350);
  push({ type: "status", status: "searching_knowledge_base", timestamp: new Date().toISOString() });
  await sleep(450);
  push({ type: "status", status: "retrieving_documents", timestamp: new Date().toISOString() });
  await sleep(400);
  push({ type: "sources", sources: mockSources });
  push({ type: "confidence", confidence: 0.89 });

  if (needsApproval) {
    push({ type: "status", status: "waiting_for_approval", timestamp: new Date().toISOString() });
    const approval: Approval = {
      id: uuid(),
      operation: "restart_service",
      description: "Restart production service (requested via chat)",
      riskLevel: "high",
      status: "pending",
      requestedBy: "u-user",
      requestedByName: "Jane Employee",
      requestedArguments: { service: "auth-gateway", environment: "production" },
      conversationId,
      createdAt: new Date().toISOString(),
    };
    approvals = [approval, ...approvals];
    push({ type: "approval_request", approval: { id: approval.id, operation: approval.operation, riskLevel: approval.riskLevel, status: "pending", requestedBy: approval.requestedByName ?? "", requestedArguments: approval.requestedArguments, createdAt: approval.createdAt } });
  } else {
    push({ type: "status", status: "generating_response", timestamp: new Date().toISOString() });
  }

  // Stream word-by-word chunks
  const words = answer.split(/(?<=\s)/);
  for (const w of words) {
    push({ type: "message_chunk", content: w });
    await sleep(28);
  }

  const assistantMessage: ChatMessage = {
    id: uuid(),
    conversationId,
    role: "assistant",
    content: answer,
    sources: mockSources,
    confidence: 0.89,
    approvalRequest: needsApproval
      ? { id: approvals[0].id, operation: "restart_service", riskLevel: "high", status: "pending", requestedBy: "Jane Employee", requestedArguments: { service: "auth-gateway" }, createdAt: new Date().toISOString() }
      : undefined,
    createdAt: new Date().toISOString(),
  };
  const conv = conversations.find((c) => c.id === conversationId);
  if (conv) {
    conv.messages = [...(conv.messages ?? []), assistantMessage];
    conv.updatedAt = new Date().toISOString();
  }
  push({ type: "done", messageId: assistantMessage.id });
}

export const mockChatApi = {
  async createConversation(payload?: { title?: string }): Promise<Conversation> {
    await delay();
    const conv: Conversation = {
      id: uuid(),
      title: payload?.title ?? "New conversation",
      userId: "u-user",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messages: [],
    };
    conversations = [conv, ...conversations];
    return conv;
  },
  async listConversations() {
    await delay(200);
    return paginate(conversations.map(({ messages, ...rest }) => ({ ...rest, messageCount: messages?.length ?? 0 })), 1, 50);
  },
  async getConversation(id: string): Promise<Conversation> {
    await delay(150);
    const conv = conversations.find((c) => c.id === id);
    if (!conv) throw new ApiClientError("Conversation not found", 404);
    return conv;
  },
  async sendMessage(conversationId: string, content: string): Promise<ChatMessage> {
    await delay();
    const msg: ChatMessage = {
      id: uuid(),
      conversationId,
      role: "user",
      content,
      createdAt: new Date().toISOString(),
    };
    const conv = conversations.find((c) => c.id === conversationId);
    if (conv) conv.messages = [...(conv.messages ?? []), msg];
    return msg;
  },
  async submitFeedback(messageId: string, feedback: "up" | "down"): Promise<void> {
    await delay(150);
    for (const c of conversations) {
      const m = c.messages?.find((x) => x.id === messageId);
      if (m) m.feedback = feedback;
    }
  },
};

// ============================================
// Documents
// ============================================

export const mockDocumentApi = {
  async list(params?: { page?: number; pageSize?: number; search?: string }) {
    await delay(250);
    let items = documents;
    if (params?.search) {
      const q = params.search.toLowerCase();
      items = items.filter((d) => d.title.toLowerCase().includes(q) || d.fileName.toLowerCase().includes(q));
    }
    return paginate(items, params?.page ?? 1, params?.pageSize ?? 20);
  },
  async get(id: string): Promise<KnowledgeDocument> {
    await delay(150);
    const doc = documents.find((d) => d.id === id);
    if (!doc) throw new ApiClientError("Document not found", 404);
    return doc;
  },
  async upload(file: File, title?: string): Promise<KnowledgeDocument> {
    await delay(400);
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "txt";
    const doc: KnowledgeDocument = {
      id: uuid(),
      title: title ?? file.name.replace(/\.[^.]+$/, ""),
      fileName: file.name,
      fileType: (["pdf", "docx", "txt"].includes(ext) ? ext : "other") as KnowledgeDocument["fileType"],
      fileSize: file.size,
      status: "processing",
      indexingProgress: 12,
      uploadedBy: "u-user",
      uploadedByName: "Jane Employee",
      permission: "department",
      chunkCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    documents = [doc, ...documents];
    // Simulate indexing completing in the background
    setTimeout(() => {
      doc.status = "indexed";
      doc.indexingProgress = 100;
      doc.chunkCount = 24;
      doc.updatedAt = new Date().toISOString();
    }, 3000);
    return doc;
  },
  async remove(id: string): Promise<void> {
    await delay(200);
    documents = documents.filter((d) => d.id !== id);
  },
};

// ============================================
// Tickets
// ============================================

export const mockTicketApi = {
  async list(params?: { page?: number; pageSize?: number; status?: string; priority?: string; search?: string }) {
    await delay(250);
    let items = tickets;
    if (params?.status && params.status !== "all") items = items.filter((t) => t.status === params.status);
    if (params?.priority && params.priority !== "all") items = items.filter((t) => t.priority === params.priority);
    if (params?.search) {
      const q = params.search.toLowerCase();
      items = items.filter((t) => t.title.toLowerCase().includes(q));
    }
    return paginate(items, params?.page ?? 1, params?.pageSize ?? 20);
  },
  async get(id: string): Promise<Ticket> {
    await delay(150);
    const t = tickets.find((x) => x.id === id);
    if (!t) throw new ApiClientError("Ticket not found", 404);
    return { ...t, history: t.history ?? [{ id: uuid(), action: "Ticket created", actor: t.createdByName ?? "System", createdAt: t.createdAt }] };
  },
  async create(payload: CreateTicketPayload): Promise<Ticket> {
    await delay(300);
    const ticket: Ticket = {
      id: uuid(),
      ...payload,
      status: "open",
      createdBy: "u-user",
      createdByName: "Jane Employee",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    tickets = [ticket, ...tickets];
    return ticket;
  },
  async update(id: string, payload: UpdateTicketPayload): Promise<Ticket> {
    await delay(250);
    const idx = tickets.findIndex((t) => t.id === id);
    if (idx === -1) throw new ApiClientError("Ticket not found", 404);
    tickets[idx] = { ...tickets[idx], ...payload, updatedAt: new Date().toISOString() };
    return tickets[idx];
  },
};

// ============================================
// Approvals
// ============================================

export const mockApprovalApi = {
  async list(params?: { page?: number; pageSize?: number; status?: string }) {
    await delay(250);
    let items = approvals;
    if (params?.status) items = items.filter((a) => a.status === params.status);
    return paginate(items, params?.page ?? 1, params?.pageSize ?? 20);
  },
  async approve(id: string): Promise<Approval> {
    await delay(300);
    const a = approvals.find((x) => x.id === id);
    if (!a) throw new ApiClientError("Approval not found", 404);
    a.status = "approved";
    a.reviewedBy = "u-engineer";
    a.reviewedByName = "Evan Engineer";
    a.reviewedAt = new Date().toISOString();
    return a;
  },
  async reject(id: string, reason?: string): Promise<Approval> {
    await delay(300);
    const a = approvals.find((x) => x.id === id);
    if (!a) throw new ApiClientError("Approval not found", 404);
    a.status = "rejected";
    a.rejectionReason = reason ?? null;
    a.reviewedBy = "u-engineer";
    a.reviewedByName = "Evan Engineer";
    a.reviewedAt = new Date().toISOString();
    return a;
  },
};

// ============================================
// Admin / Analytics
// ============================================

export const mockAdminApi = {
  async analytics(): Promise<AnalyticsOverview> {
    await delay(300);
    const priorityDistribution = { low: 0, medium: 0, high: 0, critical: 0 } as AnalyticsOverview["priorityDistribution"];
    for (const t of tickets) priorityDistribution[t.priority]++;
    return {
      totalTickets: tickets.length,
      openTickets: tickets.filter((t) => t.status === "open").length,
      resolvedTickets: tickets.filter((t) => t.status === "resolved" || t.status === "closed").length,
      pendingApprovals: approvals.filter((a) => a.status === "pending").length,
      aiInteractions: 1284,
      avgAgentResponseTimeMs: 1840,
      avgRetrievalQuality: 0.86,
      escalationRate: 0.07,
      positiveFeedbackRate: 0.92,
      toolExecutions: { total: 342, succeeded: 318, failed: 24 },
      priorityDistribution,
      recentActivity: [
        { id: "act-1", type: "ticket", description: "Ticket “Laptop battery swelling” created (critical)", actor: "Jane Employee", createdAt: hoursAgo(2) },
        { id: "act-2", type: "approval", description: "Approval requested: restart_service on auth-gateway", actor: "Jane Employee", createdAt: hoursAgo(1) },
        { id: "act-3", type: "document", description: "Document “Network Troubleshooting Runbook” uploaded", actor: "Ava Admin", createdAt: hoursAgo(1) },
        { id: "act-4", type: "chat", description: "AI conversation completed with 2 sources cited", createdAt: hoursAgo(3) },
      ],
      recentTickets: tickets.slice(0, 5),
    };
  },
  async auditLogs(params?: { page?: number; pageSize?: number }) {
    await delay(250);
    return paginate(auditLogs, params?.page ?? 1, params?.pageSize ?? 20);
  },
  async users() {
    await delay(250);
    return paginate(MOCK_USERS, 1, 50);
  },
};
