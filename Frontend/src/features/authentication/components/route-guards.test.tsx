import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ProtectedRoute, PublicRoute } from "./route-guards";
import { useAuthStore } from "@/stores/auth-store";

function setup(authed: boolean, role: "user" | "engineer" | "admin" = "user") {
  useAuthStore.setState({
    user: authed
      ? {
          id: "u-1",
          email: "jane@company.com",
          name: "Jane",
          role,
          isActive: true,
          createdAt: new Date().toISOString(),
        }
      : null,
    isAuthenticated: authed,
    isLoading: false,
  });
  return render(
    <MemoryRouter initialEntries={["/admin/users"]}>
      <Routes>
        <Route element={<ProtectedRoute requiredRoles={["admin"]} />}>
          <Route path="/admin/users" element={<div>Admin Content</div>} />
        </Route>
        <Route path="/login" element={<div>Login Page</div>} />
        <Route path="/dashboard" element={<div>Dashboard</div>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("ProtectedRoute", () => {
  beforeEach(() => {
    useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: false });
  });

  it("redirects unauthenticated users to login", () => {
    setup(false);
    expect(screen.getByText("Login Page")).toBeInTheDocument();
    expect(screen.queryByText("Admin Content")).not.toBeInTheDocument();
  });

  it("allows admins through", () => {
    setup(true, "admin");
    expect(screen.getByText("Admin Content")).toBeInTheDocument();
  });

  it("blocks non-admin roles (redirects to dashboard)", () => {
    setup(true, "user");
    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Admin Content")).not.toBeInTheDocument();
  });

  it("PublicRoute redirects authenticated users away", () => {
    useAuthStore.setState({
      user: {
        id: "u-1", email: "a@b.com", name: "A", role: "user", isActive: true,
        createdAt: new Date().toISOString(),
      },
      isAuthenticated: true,
      isLoading: false,
    });
    render(
      <MemoryRouter initialEntries={["/login"]}>
        <Routes>
          <Route element={<PublicRoute />}>
            <Route path="/login" element={<div>Login Form</div>} />
          </Route>
          <Route path="/dashboard" element={<div>Dashboard</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Dashboard")).toBeInTheDocument();
    expect(screen.queryByText("Login Form")).not.toBeInTheDocument();
  });
});
