import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/common/error-state";
import { EmptyState } from "@/components/common/empty-state";
import { useUsers, useUpdateUserRole } from "../hooks/use-admin";
import { initials, formatDate } from "@/utils/formatters";
import type { User, UserRole } from "@/types";

const ROLE_VARIANTS: Record<UserRole, "secondary" | "info" | "success"> = {
  user: "secondary",
  engineer: "info",
  admin: "success",
};

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  user: "Employees — chat, tickets, knowledge base (read).",
  engineer: "IT staff — + approvals, ticket assignment & updates.",
  admin: "Administrators — + analytics, user/role management, audit logs.",
};

export function UsersPage() {
  const { data, isPending, isError, refetch } = useUsers({ page: 1, pageSize: 50 });
  const updateRole = useUpdateUserRole();

  return (
    <div>
      <PageHeader
        title="User Management"
        description="View users and manage their roles. Role changes take effect on the backend immediately."
      />

      {isPending && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      )}

      {isError && <ErrorState onRetry={() => void refetch()} />}

      {data && data.data.length === 0 && (
        <EmptyState title="No users" description="No users found in the system." />
      )}

      {data && data.data.length > 0 && (
        <Card>
          <CardContent className="divide-y p-0">
            {data.data.map((user: User) => (
              <div key={user.id} className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
                <Avatar className="h-10 w-10">
                  <AvatarFallback>{initials(user.name)}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{user.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {user.email}
                    {user.department ? ` · ${user.department}` : ""} · Joined {formatDate(user.createdAt)}
                  </p>
                </div>
                <Badge variant={ROLE_VARIANTS[user.role]} className="capitalize">
                  {user.role}
                </Badge>
                <Select
                  value={user.role}
                  onValueChange={(role) =>
                    updateRole.mutate({ userId: user.id, role: role as UserRole })
                  }
                  disabled={updateRole.isPending}
                >
                  <SelectTrigger className="w-[140px]" aria-label={`Change role for ${user.name}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">User</SelectItem>
                    <SelectItem value="engineer">Engineer</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Role capabilities</CardTitle>
          <CardDescription>UI gating only — the backend enforces authorization on every request.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {(Object.keys(ROLE_DESCRIPTIONS) as UserRole[]).map((role) => (
            <div key={role} className="flex items-center gap-3">
              <Badge variant={ROLE_VARIANTS[role]} className="w-24 justify-center capitalize">{role}</Badge>
              <span className="text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
