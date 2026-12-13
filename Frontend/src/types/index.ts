// ==========================================
// Core Domain Types (Feature-Agnostic)
// ==========================================

export type UUID = string

/** Backend standard envelope: { success, data?, error? } */
export interface ApiEnvelope<T = unknown> {
  success: boolean
  data?: T
  error?: {
    message: string
    code?: string
    details?: unknown
  } | string
}

/** Standard paginated response from the backend */
export interface PaginatedResponse<T> {
  data: T[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface QueryParams {
  page?: number
  pageSize?: number
  search?: string
  sortBy?: string
  sortOrder?: 'asc' | 'desc'
}

/** Role hierarchy used by RBAC navigation (mirrors backend roles) */
export type UserRole = 'user' | 'engineer' | 'admin'

/** Authenticated principal */
export interface User {
  id: UUID
  email: string
  name: string
  role: UserRole
  department?: string
  avatarUrl?: string
  isActive: boolean
  createdAt: string
}

/** Auth token bundle returned by backend (when using Bearer tokens) */
export interface AuthTokens {
  accessToken: string
  refreshToken?: string
  expiresIn?: number
}

export interface LoginPayload {
  email: string
  password: string
}

export interface LoginResponse {
  user: User
  tokens: AuthTokens
}

export interface RegisterPayload {
  name: string
  email: string
  password: string
  department?: string
}

export interface ForgotPasswordPayload {
  email: string
}

// ==========================================
// Chat / AI Agent Types
// ==========================================

/** Agent execution states emitted by the backend over SSE.
 * Values mirror the spec; UI displays ONLY events received from the backend. */
export type AgentStatus =
  | 'understanding_request'
  | 'searching_knowledge_base'
  | 'retrieving_documents'
  | 'generating_response'
  | 'waiting_for_approval'
  | 'executing_operation'
  | 'escalating_request'
  | 'idle'
  | 'completed'
  | 'failed'

export interface AgentProgressEvent {
  /** Discriminator — backend sends { type: 'status', status } */
  type: 'status'
  status: AgentStatus
  /** Optional free-form detail from the backend (e.g. tool name) */
  detail?: string
  timestamp: string
}

/** A source document cited by the AI response */
export interface SourceCitation {
  id: string
  documentId?: UUID
  title: string
  /** Short excerpt / chunk text retrieved from the source */
  excerpt?: string
  /** Relevance / similarity score 0..1 supplied by backend */
  score?: number
  /** Page number within the source document, when available */
  page?: number
  url?: string
}

export interface ToolExecution {
  id: string
  /** Tool name as invoked by the agent (e.g. "restart-service") */
  name: string
  status: 'running' | 'completed' | 'failed' | 'waiting_approval'
  startedAt: string
  endedAt?: string
  /** Operation arguments the frontend must NEVER execute directly */
  arguments?: Record<string, unknown>
  result?: string
}

export interface ApprovalRequestRef {
  id: UUID
  /** Operation that requires approval */
  operation: string
  /** Risk level assigned by the backend */
  riskLevel: 'low' | 'medium' | 'high' | 'critical'
  status: 'pending' | 'approved' | 'rejected' | 'expired'
  requestedBy: string
  requestedArguments?: Record<string, unknown>
  createdAt: string
}

export interface ChatMessage {
  id: UUID
  conversationId: UUID
  role: 'user' | 'assistant' | 'system' | 'tool'
  content: string
  sources?: SourceCitation[]
  /** Confidence 0..1 — only shown when supplied by backend */
  confidence?: number
  toolExecutions?: ToolExecution[]
  approvalRequest?: ApprovalRequestRef
  escalation?: {
    escalated: boolean
    reason?: string
    ticketId?: UUID
  }
  feedback?: 'up' | 'down'
  createdAt: string
  /** True while the message is being streamed (client-side only) */
  isStreaming?: boolean
}

export interface Conversation {
  id: UUID
  title: string
  userId: UUID
  createdAt: string
  updatedAt: string
  messages?: ChatMessage[]
  messageCount?: number
}

export interface CreateConversationPayload {
  title?: string
}

export interface SendMessagePayload {
  content: string
}

/** SSE stream event envelope from the backend.
 * NOTE: The frontend renders whatever the backend sends; it does not invent states. */
export type ChatStreamEvent =
  | AgentProgressEvent
  | { type: 'message_chunk'; content: string; messageId?: string }
  | { type: 'sources'; sources: SourceCitation[] }
  | { type: 'confidence'; confidence: number }
  | { type: 'tool_execution'; execution: ToolExecution }
  | { type: 'approval_request'; approval: ApprovalRequestRef }
  | { type: 'escalation'; escalation: NonNullable<ChatMessage['escalation']> }
  | { type: 'done'; messageId?: string }
  | { type: 'error'; error: string }

// ==========================================
// Document / Knowledge Base Types
// ==========================================

export type DocumentStatus = 'uploaded' | 'processing' | 'indexed' | 'failed'

export interface KnowledgeDocument {
  id: UUID
  title: string
  fileName: string
  fileType: 'pdf' | 'docx' | 'txt' | 'md' | 'other'
  fileSize: number
  status: DocumentStatus
  /** Indexing progress 0..100 supplied by backend, when available */
  indexingProgress?: number
  uploadedBy: UUID
  uploadedByName?: string
  /** Permission scope as assigned by backend */
  permission: 'private' | 'department' | 'public'
  department?: string
  chunkCount?: number
  createdAt: string
  updatedAt: string
}

export interface DocumentUploadPayload {
  file: File
  title?: string
}

// ==========================================
// Ticket Types
// ==========================================

export type TicketStatus =
  | 'open'
  | 'in_progress'
  | 'resolved'
  | 'closed'
  | 'escalated'

export type TicketPriority = 'low' | 'medium' | 'high' | 'critical'

export interface TicketHistoryEntry {
  id: string
  action: string
  actor: string
  details?: string
  createdAt: string
}

export interface Ticket {
  id: UUID
  title: string
  description: string
  status: TicketStatus
  priority: TicketPriority
  createdBy: UUID
  createdByName?: string
  assignedTo?: UUID | null
  assignedToName?: string | null
  department?: string
  tags?: string[]
  resolutionNotes?: string | null
  history?: TicketHistoryEntry[]
  createdAt: string
  updatedAt: string
}

export interface CreateTicketPayload {
  title: string
  description: string
  priority: TicketPriority
  department?: string
  tags?: string[]
}

export interface UpdateTicketPayload {
  title?: string
  description?: string
  status?: TicketStatus
  priority?: TicketPriority
  assignedTo?: UUID | null
  resolutionNotes?: string | null
}

export interface TicketFilters extends QueryParams {
  status?: TicketStatus | 'all'
  priority?: TicketPriority | 'all'
  assignedToMe?: boolean
}

// ==========================================
// Approval Types
// ==========================================

export interface Approval {
  id: UUID
  operation: string
  description?: string
  riskLevel: 'low' | 'medium' | 'high' | 'critical'
  status: 'pending' | 'approved' | 'rejected' | 'expired'
  requestedBy: UUID
  requestedByName?: string
  requestedArguments: Record<string, unknown>
  conversationId?: UUID | null
  reviewedBy?: UUID | null
  reviewedByName?: string | null
  reviewedAt?: string | null
  rejectionReason?: string | null
  createdAt: string
}

// ==========================================
// Analytics Types
// ==========================================

export interface AnalyticsOverview {
  totalTickets: number
  openTickets: number
  resolvedTickets: number
  pendingApprovals: number
  aiInteractions: number
  avgAgentResponseTimeMs?: number
  avgRetrievalQuality?: number
  escalationRate?: number
  positiveFeedbackRate?: number
  toolExecutions: {
    total: number
    succeeded: number
    failed: number
  }
  priorityDistribution: Record<TicketPriority, number>
  recentActivity: ActivityItem[]
  recentTickets: Ticket[]
}

export interface ActivityItem {
  id: string
  type: 'ticket' | 'approval' | 'document' | 'chat' | 'system'
  description: string
  actor?: string
  createdAt: string
}

export interface AuditLog {
  id: UUID
  actorId?: UUID | null
  actorEmail?: string | null
  action: string
  resource?: string
  details?: Record<string, unknown>
  ipAddress?: string | null
  createdAt: string
}

// ==========================================
// UI / Misc
// ==========================================

export interface ApiError {
  message: string
  status?: number
  code?: string
  details?: unknown
}
