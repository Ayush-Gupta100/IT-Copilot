import { Link, useLocation } from "react-router-dom";
import { Menu, Bell, Sun, Moon, Monitor, ChevronRight } from "lucide-react";
import { useUiStore } from "@/stores/ui-store";
import { useThemeStore, type Theme } from "@/stores/theme-store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { usePendingApprovalsCount } from "@/features/approvals/hooks/use-approvals";
import { ROUTES } from "@/utils/env";

const TITLES: Record<string, string> = {
  [ROUTES.DASHBOARD]: "Dashboard",
  [ROUTES.CHAT]: "AI Assistant",
  [ROUTES.KNOWLEDGE_BASE]: "Knowledge Base",
  [ROUTES.TICKETS]: "Tickets",
  [ROUTES.APPROVALS]: "Approval Center",
  [ROUTES.ANALYTICS]: "Analytics",
  [ROUTES.ADMIN_USERS]: "User Management",
  [ROUTES.ADMIN_ROLES]: "Role Management",
  [ROUTES.ADMIN_PERMISSIONS]: "Document Permissions",
  [ROUTES.ADMIN_AUDIT]: "Audit Logs",
  [ROUTES.ADMIN_CONFIG]: "System Configuration",
};

function themeIcon(theme: Theme) {
  if (theme === "dark") return <Moon className="h-4 w-4" />;
  if (theme === "light") return <Sun className="h-4 w-4" />;
  return <Monitor className="h-4 w-4" />;
}

export function Header() {
  const { pathname } = useLocation();
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const { theme, setTheme } = useThemeStore();
  const { data: pendingCount } = usePendingApprovalsCount();

  const title =
    Object.entries(TITLES).find(([path]) => pathname.startsWith(path))?.[1] ?? "IT Copilot";

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/60 sm:px-6">
      <Button variant="ghost" size="icon" className="lg:hidden" onClick={toggleSidebar} aria-label="Toggle menu">
        <Menu className="h-5 w-5" />
      </Button>

      <div className="flex items-center gap-1.5 text-sm">
        <Link to={ROUTES.DASHBOARD} className="text-muted-foreground hover:text-foreground">
          IT Copilot
        </Link>
        <ChevronRight className="h-4 w-4 text-muted-foreground" />
        <span className="font-medium">{title}</span>
      </div>

      <div className="ml-auto flex items-center gap-1">
        {/* Pending approvals shortcut */}
        <Button variant="ghost" size="icon" asChild className="relative" aria-label="Pending approvals">
          <Link to={ROUTES.APPROVALS}>
            <Bell className="h-5 w-5" />
            {pendingCount != null && pendingCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                {pendingCount}
              </span>
            )}
          </Link>
        </Button>

        {/* Theme switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Toggle theme">
              {themeIcon(theme)}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => setTheme("light")}>
              <Sun className="h-4 w-4" /> Light
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme("dark")}>
              <Moon className="h-4 w-4" /> Dark
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setTheme("system")}>
              <Monitor className="h-4 w-4" /> System
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
