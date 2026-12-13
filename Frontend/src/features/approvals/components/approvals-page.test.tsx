import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApprovalsPage } from "./approvals-page";
import * as approvalApiModule from "@/services/approval-api";
import { useAuthStore } from "@/stores/auth-store";

vi.mock("@/services/approval-api", () => ({
  approvalApi: {
    list: vi.fn(),
    pending: vi.fn(),
    approve: vi.fn(),
    reject: vi.fn(),
  },
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ApprovalsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const pendingApproval = {
  id: "ap-1",
  operation: "restart_service",
  description: "Restart auth-gateway",
  riskLevel: "high" as const,
  status: "pending" as const,
  requestedBy: "u-2",
  requestedByName: "Jane Employee",
  requestedArguments: { service: "auth-gateway", environment: "production" },
  createdAt: new Date().toISOString(),
};

describe("ApprovalsPage", () => {
  beforeEachSetup();
  function beforeEachSetup() {
    useAuthStore.setState({
      user: {
        id: "u-eng", email: "eng@company.com", name: "Evan Engineer",
        role: "engineer", isActive: true, createdAt: new Date().toISOString(),
      },
      isAuthenticated: true,
      isLoading: false,
    });
  }

  it("lists pending approvals with risk level and arguments", async () => {
    vi.mocked(approvalApiModule.approvalApi.list).mockResolvedValue({
      data: [pendingApproval],
      total: 1,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    });
    renderPage();
    expect(await screen.findByText("restart_service")).toBeInTheDocument();
    expect(screen.getByText(/high risk/i)).toBeInTheDocument();
    expect(screen.getAllByText(/auth-gateway/).length).toBeGreaterThan(0);
  });

  it("approves via the API (never executes directly)", async () => {
    vi.mocked(approvalApiModule.approvalApi.list).mockResolvedValue({
      data: [pendingApproval],
      total: 1,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    });
    vi.mocked(approvalApiModule.approvalApi.approve).mockResolvedValue({
      ...pendingApproval,
      status: "approved",
    });
    renderPage();
    await screen.findByText("restart_service");
    await userEvent.click(screen.getByRole("button", { name: /^approve$/i }));
    await waitFor(() => {
      expect(approvalApiModule.approvalApi.approve).toHaveBeenCalledWith("ap-1");
    });
  });
});
