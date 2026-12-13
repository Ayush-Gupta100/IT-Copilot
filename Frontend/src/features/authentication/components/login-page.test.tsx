import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LoginPage } from "@/features/authentication/components/login-page";
import { useAuthStore } from "@/stores/auth-store";
import * as authApiModule from "@/services/auth-api";

vi.mock("@/services/auth-api", () => ({
  authApi: {
    login: vi.fn(),
    register: vi.fn(),
    forgotPassword: vi.fn(),
    me: vi.fn(),
    logout: vi.fn(),
    refresh: vi.fn(),
  },
}));

function renderLogin() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
  });

  it("renders email and password fields", () => {
    renderLogin();
    expect(screen.getByLabelText(/^email$/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^password$/i)).toBeInTheDocument();
  });

  it("shows validation errors for empty submission", async () => {
    renderLogin();
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    expect(await screen.findByText(/email is required/i)).toBeInTheDocument();
    expect(await screen.findByText(/password is required/i)).toBeInTheDocument();
  });

  it("shows server error on failed login", async () => {
    vi.mocked(authApiModule.authApi.login).mockRejectedValueOnce(
      Object.assign(new Error("Invalid email or password"), { status: 401 }),
    );
    renderLogin();
    await userEvent.type(screen.getByLabelText(/^email$/i), "jane@company.com");
    await userEvent.type(screen.getByLabelText(/^password$/i), "wrong-password");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(/invalid email or password/i),
    );
  });

  it("signs in and navigates on success", async () => {
    vi.mocked(authApiModule.authApi.login).mockResolvedValueOnce({
      user: {
        id: "u-1",
        email: "jane@company.com",
        name: "Jane Employee",
        role: "user",
        isActive: true,
        createdAt: new Date().toISOString(),
      },
      tokens: { accessToken: "token-123" },
    });
    renderLogin();
    await userEvent.type(screen.getByLabelText(/^email$/i), "jane@company.com");
    await userEvent.type(screen.getByLabelText(/^password$/i), "secret123");
    await userEvent.click(screen.getByRole("button", { name: /sign in/i }));
    await waitFor(() => {
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
    });
  });
});
