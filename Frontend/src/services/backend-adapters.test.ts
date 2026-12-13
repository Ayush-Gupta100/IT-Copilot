import { describe, expect, it } from "vitest";
import {
  mapApproval,
  mapAuthResponse,
  mapConversation,
  mapDocument,
  mapBackendStreamEvents,
  mapTicket,
  ticketStatusPath,
  toBackendApprovalStatus,
  toPaginatedResponse,
} from "./backend-adapters";

describe("backend contract adapters", () => {
  it("maps flat pagination and backend users", () => {
    const page = toPaginatedResponse(
      {
        items: [{ id: "u1", email: "a@example.com", full_name: "Ada", role: "IT_ENGINEER", is_active: true, created_at: "2026-01-01T00:00:00Z" }],
        total: 1,
        page: 1,
        per_page: 20,
        pages: 1,
      },
      (item) => item as never,
    );

    expect(page).toMatchObject({ total: 1, page: 1, pageSize: 20, totalPages: 1 });
    const mapped = toPaginatedResponse(
      {
        items: [{ id: "u1", email: "a@example.com", full_name: "Ada", role: "IT_ENGINEER", is_active: true, created_at: "2026-01-01T00:00:00Z" }],
        total: 1,
        page: 1,
        per_page: 20,
        pages: 1,
      },
      (item) => {
        const user = item as { role: string };
        return user.role;
      },
    );
    expect(mapped.data).toEqual(["IT_ENGINEER"]);
  });

  it("maps flat auth responses", () => {
    const result = mapAuthResponse({
      access_token: "access",
      refresh_token: "refresh",
      token_type: "bearer",
      expires_in: 900,
      user: {
        id: "u1",
        email: "a@example.com",
        full_name: "Ada Lovelace",
        role: "ADMIN",
        department: "IT",
        is_active: true,
        created_at: "2026-01-01T00:00:00Z",
        updated_at: "2026-01-01T00:00:00Z",
      },
    });

    expect(result.tokens).toEqual({ accessToken: "access", refreshToken: "refresh", expiresIn: 900 });
    expect(result.user).toMatchObject({ name: "Ada Lovelace", role: "admin", isActive: true });
  });

  it("maps ticket and approval enum dialects", () => {
    expect(mapTicket({ id: "t1", title: "T", description: "D", status: "ASSIGNED", priority: "HIGH", created_by: "u1", assigned_to: "u2", created_at: "x", updated_at: "y" })).toMatchObject({
      status: "in_progress",
      priority: "high",
      assignedTo: "u2",
    });
    expect(mapTicket({ id: "t1", title: "T", description: "D", status: "PENDING_APPROVAL", priority: "LOW", created_by: "u1", created_at: "x", updated_at: "y" }).status).toBe("escalated");
    expect(ticketStatusPath("OPEN", "RESOLVED")).toEqual(["IN_PROGRESS", "RESOLVED"]);
    expect(mapApproval({ id: "a1", user_id: "u1", requested_action: "create_ticket", action_arguments: { title: "Help" }, risk_level: "HIGH", status: "EXECUTED", payload_hash: "h", created_at: "x" })).toMatchObject({
      operation: "create_ticket",
      status: "approved",
      riskLevel: "high",
      requestedArguments: { title: "Help" },
    });
    expect(toBackendApprovalStatus("approved")).toBe("EXECUTED");
  });

  it("maps documents and conversation messages with citations", () => {
    expect(mapDocument({ id: "d1", filename: "guide.md", storage_path: "/tmp/guide.md", uploaded_by: "u1", classification: "PUBLIC", processing_status: "READY", created_at: "x", updated_at: "y" })).toMatchObject({
      title: "guide",
      fileType: "md",
      status: "indexed",
      permission: "public",
    });

    const conversation = mapConversation({
      id: "c1",
      user_id: "u1",
      title: "VPN",
      status: "ACTIVE",
      created_at: "x",
      updated_at: "y",
      messages: [
        {
          id: "m1",
          conversation_id: "c1",
          role: "ASSISTANT",
          content: "Reconnect the VPN.",
          metadata: { citations: [{ document_id: "d1", filename: "vpn.pdf", chunk_id: "chunk-1", relevance_score: 0.9, page: 2 }] },
          created_at: "x",
        },
      ],
    });

    expect(conversation.messages?.[0]).toMatchObject({
      role: "assistant",
      sources: [{ documentId: "d1", title: "vpn", excerpt: undefined, score: 0.9, page: 2 }],
    });
  });

  it("translates backend stream tokens and done payloads", () => {
    expect(mapBackendStreamEvents({ type: "token", content: "Hello " })).toEqual([
      { type: "message_chunk", content: "Hello " },
    ]);

    const done = mapBackendStreamEvents({
      type: "done",
      citations: [{ document_id: "d1", filename: "vpn.pdf", relevance_score: 0.8 }],
      suggested_action: { action: "create_ticket", arguments: { title: "VPN help" }, risk_level: "MEDIUM" },
    });
    expect(done.map((event) => event.type)).toEqual(["sources", "status", "done"]);
    expect(done[0]).toMatchObject({ type: "sources", sources: [{ title: "vpn", score: 0.8 }] });
    expect(done[1]).toMatchObject({ type: "status", status: "waiting_for_approval", detail: "create_ticket" });
  });
});
