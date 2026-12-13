import { Link, NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  MessagesSquare,
  BookOpen,
  Ticket,
  ShieldCheck,
  BarChart3,
  Users,
  KeyRound,
  ScrollText,
  Settings,
  Bot,
  ChevronLeft,
  ChevronRight,
  LogOut,
} from "lucide-react";
import { useAuthStore, isAdmin, isEngineerOrAdmin } from "@/stores/auth-store";
import { useUiStore } from "@/stores/ui-store";
import { cn } from "@/lib/utils";
import { initials } from "@/utils/formatters";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { usePendingApprovalsCount } from "@/features/approvals/hooks/use-approvals";
import { ROUTES } from "@/utils/env";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  /** roles allowed to see this item (UI only — backend still enforces) */
  roles?: Array<"user" | "engineer" | "admin">;
  badge?: number;
}

export function Sidebar() {
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleCollapsed = useUiStore((s) => s.toggleSidebarCollapsed);
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);
  const { pathname } = useLocation();

  const admin = isAdmin(user);
  const engineerOrAdmin = isEngineerOrAdmin(user);

  const mainNav: NavItem[] = [
    { to: ROUTES.DASHBOARD, label: "Dashboard", icon: LayoutDashboard },
    { to: ROUTES.CHAT, label: "AI Assistant", icon: MessagesSquare },
    { to: ROUTES.KNOWLEDGE_BASE, label: "Knowledge Base", icon: BookOpen },
    { to: ROUTES.TICKETS, label: "Tickets", icon: Ticket },
    ...(engineerOrAdmin
      ? [{ to: ROUTES.APPROVALS, label: "Approvals", icon: ShieldCheck } as NavItem]
      : []),
    ...(admin ? [{ to: ROUTES.ANALYTICS, label: "Analytics", icon: BarChart3 } as NavItem] : []),
  ];

  const adminNav: NavItem[] = admin
    ? [
        { to: ROUTES.ADMIN_USERS, label: "Users", icon: Users },
        { to: ROUTES.ADMIN_ROLES, label: "Roles", icon: KeyRound },
        { to: ROUTES.ADMIN_PERMISSIONS, label: "Permissions", icon: ShieldCheck },
        { to: ROUTES.ADMIN_AUDIT, label: "Audit Logs", icon: ScrollText },
        { to: ROUTES.ADMIN_CONFIG, label: "Settings", icon: Settings },
      ]
    : [];

  const { data: pendingCount } = usePendingApprovalsCount();
  const pendingBadge = pendingCount && pendingCount > 0 ? pendingCount : undefined;

  const renderItem = (item: NavItem) => {
    const isActive =
      item.to === ROUTES.CHAT
        ? pathname.startsWith("/chat")
        : pathname === item.to || pathname.startsWith(`${item.to}/`);
    const badge = item.to === ROUTES.APPROVALS ? pendingBadge : item.badge;

    return (
      <NavLink
        key={item.to}
        to={item.to}
        onClick={() => setSidebarOpen(false)}
        className={cn(
          "group flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
          isActive
            ? "bg-sidebar-accent text-sidebar-accent-foreground"
            : "text-sidebar-foreground/80 hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground",
          collapsed && "justify-center px-2",
        )}
        title={collapsed ? item.label : undefined}
      >
        <item.icon className={cn("h-5 w-5 shrink-0", isActive && "text-sidebar-primary")} />
        {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
        {!collapsed && badge != null && (
          <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
            {badge}
          </span>
        )}
      </NavLink>
    );
  };

  return (
    <aside
      className={cn(
        "fixed inset-y-0 left-0 z-40 flex flex-col bg-sidebar text-sidebar-foreground transition-all duration-200 lg:static",
        collapsed ? "w-[68px]" : "w-64",
      )}
    >
      {/* Brand */}
      <div className={cn("flex h-16 items-center gap-3 border-b border-sidebar-border px-4", collapsed && "justify-center px-2")}>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Bot className="h-5 w-5" />
        </div>
        {!collapsed && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight text-white">IT Copilot</p>
            <p className="truncate text-xs text-sidebar-foreground/60">Agentic RAG Support</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Primary">
        {mainNav.map(renderItem)}

        {adminNav.length > 0 && (
          <>
            <Separator className="my-3 bg-sidebar-border" />
            {!collapsed && (
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/50">
                Administration
              </p>
            )}
            {adminNav.map(renderItem)}
          </>
        )}
      </nav>

      {/* Footer: user + collapse */}
      <div className="border-t border-sidebar-border p-3">
        <div className={cn("flex items-center gap-3", collapsed && "flex-col")}>
          <Avatar className="h-9 w-9">
            <AvatarFallback className="bg-sidebar-accent text-sidebar-accent-foreground">
              {initials(user?.name)}
            </AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{user?.name ?? "User"}</p>
              <p className="truncate text-xs capitalize text-sidebar-foreground/60">
                {user?.role ?? "user"}
              </p>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void logout()}
            className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={toggleCollapsed}
          className="mt-2 hidden w-full text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground lg:flex"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          {!collapsed && <span>Collapse</span>}
        </Button>
      </div>
    </aside>
  );
}
