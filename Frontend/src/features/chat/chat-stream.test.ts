import { describe, it, expect, vi } from "vitest";
import { mockStreamChat } from "@/services/mock-api";
import type { ChatStreamEvent } from "@/types";

/**
 * Verifies the (mock) SSE contract mirrors what the live backend sends:
 * status events → sources → confidence → chunks → done.
 * The live implementation in chat-api.ts parses the same envelope from
 * EventSource, so this also documents the expected wire format.
 */
describe("chat streaming contract (mock adapter)", () => {
  it("emits status, sources, confidence, chunks and done in order", async () => {
    const events: ChatStreamEvent[] = [];
    await mockStreamChat("c-1", "My VPN keeps disconnecting", (e) => events.push(e));

    const types = events.map((e) => e.type);
    expect(types[0]).toBe("status");
    expect(types).toContain("sources");
    expect(types).toContain("confidence");
    expect(types).toContain("message_chunk");
    expect(types[types.length - 1]).toBe("done");

    const statusEvents = events.filter((e) => e.type === "status");
    const statuses = statusEvents.map((e) => (e.type === "status" ? e.status : ""));
    expect(statuses).toContain("understanding_request");
    expect(statuses).toContain("searching_knowledge_base");
    expect(statuses).toContain("retrieving_documents");

    const sourcesEvent = events.find((e) => e.type === "sources");
    if (sourcesEvent?.type === "sources") {
      expect(sourcesEvent.sources.length).toBeGreaterThan(0);
      expect(sourcesEvent.sources[0].title).toBeTruthy();
    }
  });

  it("emits an approval_request for sensitive operations", async () => {
    const events: ChatStreamEvent[] = [];
    await mockStreamChat("c-1", "Please restart the auth service", (e) => events.push(e));

    const approval = events.find((e) => e.type === "approval_request");
    expect(approval).toBeDefined();
    if (approval?.type === "approval_request") {
      expect(approval.approval.operation).toBeTruthy();
      expect(approval.approval.riskLevel).toBeDefined();
    }
    const statuses = events
      .filter((e) => e.type === "status")
      .map((e) => (e.type === "status" ? e.status : ""));
    expect(statuses).toContain("waiting_for_approval");
  });

  it("aborts cleanly when the signal fires", async () => {
    const controller = new AbortController();
    const onEvent = vi.fn();
    const promise = mockStreamChat("c-1", "hello", onEvent, controller.signal);
    setTimeout(() => controller.abort(), 10);
    await expect(promise).rejects.toThrow(/abort/i);
  });
});
