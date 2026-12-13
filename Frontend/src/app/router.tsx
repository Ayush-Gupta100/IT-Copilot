import { createBrowserRouter, Navigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/app-layout";
import { ProtectedRoute, PublicRoute } from "@/features/authentication/components/route-guards";
import { LoginPage } from "@/features/authentication/components/login-page";
import { RegisterPage } from "@/features/authentication/components/register-page";
import { ForgotPasswordPage } from "@/features/authentication/components/forgot-password-page";
import { DashboardPage } from "@/features/dashboard/components/dashboard-page";
import { ChatPage } from "@/features/chat/components/chat-page";
import { KnowledgeBasePage } from "@/features/knowledge-base/components/knowledge-base-page";
import { TicketsPage } from "@/features/tickets/components/tickets-page";
import { TicketDetailPage } from "@/features/tickets/components/ticket-detail-page";
import { ApprovalsPage } from "@/features/approvals/components/approvals-page";
import { AnalyticsPage } from "@/features/analytics/components/analytics-page";
import { UsersPage } from "@/features/administration/components/users-page";
import { RolesPage } from "@/features/administration/components/roles-page";
import { PermissionsPage } from "@/features/administration/components/permissions-page";
import { AuditLogsPage } from "@/features/administration/components/audit-logs-page";
import { SystemConfigPage } from "@/features/administration/components/system-config-page";
import { ROUTES } from "@/utils/env";

export const router = createBrowserRouter([
  // ---- Public (auth) routes ----
  {
    element: <PublicRoute />,
    children: [
      { path: ROUTES.LOGIN, element: <LoginPage /> },
      { path: ROUTES.REGISTER, element: <RegisterPage /> },
      { path: ROUTES.FORGOT_PASSWORD, element: <ForgotPasswordPage /> },
    ],
  },

  // ---- Authenticated application (all roles) ----
  {
    element: <ProtectedRoute />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: "/", element: <Navigate to={ROUTES.DASHBOARD} replace /> },
          { path: ROUTES.DASHBOARD, element: <DashboardPage /> },
          { path: ROUTES.CHAT, element: <ChatPage /> },
          { path: "/chat/:conversationId", element: <ChatPage /> },
          { path: ROUTES.KNOWLEDGE_BASE, element: <KnowledgeBasePage /> },
          { path: ROUTES.TICKETS, element: <TicketsPage /> },
          { path: "/tickets/:ticketId", element: <TicketDetailPage /> },
        ],
      },
    ],
  },

  // ---- Engineer + Admin ----
  {
    element: <ProtectedRoute requiredRoles={["engineer", "admin"]} />,
    children: [
      {
        element: <AppLayout />,
        children: [{ path: ROUTES.APPROVALS, element: <ApprovalsPage /> }],
      },
    ],
  },

  // ---- Admin only ----
  {
    element: <ProtectedRoute requiredRoles={["admin"]} />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { path: ROUTES.ANALYTICS, element: <AnalyticsPage /> },
          { path: ROUTES.ADMIN_USERS, element: <UsersPage /> },
          { path: ROUTES.ADMIN_ROLES, element: <RolesPage /> },
          { path: ROUTES.ADMIN_PERMISSIONS, element: <PermissionsPage /> },
          { path: ROUTES.ADMIN_AUDIT, element: <AuditLogsPage /> },
          { path: ROUTES.ADMIN_CONFIG, element: <SystemConfigPage /> },
          { path: ROUTES.SETTINGS, element: <SystemConfigPage /> },
        ],
      },
    ],
  },

  // ---- Fallbacks ----
  { path: "*", element: <Navigate to={ROUTES.DASHBOARD} replace /> },
]);
