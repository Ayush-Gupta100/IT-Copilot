import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SourceCitations } from "./source-citations";
import { AgentStatusIndicator } from "./agent-status";
import { MessageComposer } from "./message-composer";

const sources = [
  {
    id: "s1",
    title: "VPN Setup Guide",
    excerpt: "Clear the saved profile and re-import the company configuration.",
    score: 0.92,
    page: 3,
  },
  {
    id: "s2",
    title: "Network Runbook",
    excerpt: "Check gateway MTU when tunnels drop.",
    score: 0.64,
  },
];

describe("SourceCitations", () => {
  it("renders all sources with titles", () => {
    render(<SourceCitations sources={sources} />);
    expect(screen.getByText("VPN Setup Guide")).toBeInTheDocument();
    expect(screen.getByText("Network Runbook")).toBeInTheDocument();
    expect(screen.getByText(/sources \(2\)/i)).toBeInTheDocument();
  });

  it("expands a source to show its excerpt", () => {
    render(<SourceCitations sources={sources} />);
    fireEvent.click(screen.getByText("VPN Setup Guide"));
    expect(screen.getByText(/clear the saved profile/i)).toBeInTheDocument();
  });

  it("renders nothing when there are no sources", () => {
    const { container } = render(<SourceCitations sources={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("AgentStatusIndicator", () => {
  it("shows the backend-provided status label", () => {
    render(
      <AgentStatusIndicator status="searching_knowledge_base" isStreaming />,
    );
    expect(screen.getByText(/searching knowledge base/i)).toBeInTheDocument();
  });

  it("shows waiting-for-approval state", () => {
    render(
      <AgentStatusIndicator status="waiting_for_approval" detail="restart_service" isStreaming />,
    );
    expect(screen.getByText(/waiting for approval/i)).toBeInTheDocument();
    expect(screen.getByText(/restart_service/i)).toBeInTheDocument();
  });

  it("renders nothing when idle and not streaming", () => {
    const { container } = render(<AgentStatusIndicator status={null} isStreaming={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("MessageComposer", () => {
  it("sends on Enter and clears the input", () => {
    const onSend = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <MessageComposer onSend={onSend} isStreaming={false} />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const textarea = screen.getByLabelText(/message it copilot/i);
    fireEvent.change(textarea, { target: { value: "How do I reset my password?" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSend).toHaveBeenCalledWith("How do I reset my password?");
  });

  it("does not send empty messages", () => {
    const onSend = vi.fn();
    render(<MessageComposer onSend={onSend} isStreaming={false} />);
    const textarea = screen.getByLabelText(/message it copilot/i);
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSend).not.toHaveBeenCalled();
  });
});
