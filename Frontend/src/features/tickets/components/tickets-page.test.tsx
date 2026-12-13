import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TicketsPage } from "./tickets-page";
import * as ticketApiModule from "@/services/ticket-api";

vi.mock("@/services/ticket-api", () => ({
  ticketApi: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <TicketsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const sampleTicket = {
  id: "t-1",
  title: "VPN disconnects every 10 minutes",
  description: "The corporate VPN drops intermittently.",
  status: "open" as const,
  priority: "high" as const,
  createdBy: "u-1",
  createdByName: "Jane Employee",
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe("TicketsPage", () => {
  it("lists tickets with status and priority badges", async () => {
    vi.mocked(ticketApiModule.ticketApi.list).mockResolvedValue({
      data: [sampleTicket],
      total: 1,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    });
    renderPage();
    expect(await screen.findByText("VPN disconnects every 10 minutes")).toBeInTheDocument();
    expect(screen.getByText(/high/i)).toBeInTheDocument();
    expect(screen.getByText(/^open$/i)).toBeInTheDocument();
  });

  it("refetches with search filter", async () => {
    vi.mocked(ticketApiModule.ticketApi.list).mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    });
    renderPage();
    await screen.findByText(/no tickets found/i);
    await userEvent.type(screen.getByPlaceholderText(/search tickets/i), "vpn");
    await waitFor(() => {
      expect(ticketApiModule.ticketApi.list).toHaveBeenCalledWith(
        expect.objectContaining({ search: "vpn" }),
      );
    });
  });
});
