import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ShieldCheck, KeyRound, UserCheck, ScrollText } from "lucide-react";
import { env } from "@/utils/env";

const ROLE_MATRIX: Array<{ capability: string; user: boolean; engineer: boolean; admin: boolean }> = [
  { capability: "Chat with AI assistant", user: true, engineer: true, admin: true },
  { capability: "Search knowledge base", user: true, engineer: true, admin: true },
  { capability: "Create & track own tickets", user: true, engineer: true, admin: true },
  { capability: "Upload documents", user: true, engineer: true, admin: true },
  { capability: "Assign & update tickets", user: false, engineer: true, admin: true },
  { capability: "Approve / reject operations", user: false, engineer: true, admin: true },
  { capability: "View analytics", user: false, engineer: false, admin: true },
  { capability: "Manage users & roles", user: false, engineer: false, admin: true },
  { capability: "View audit logs", user: false, engineer: false, admin: true },
  { capability: "Manage document permissions", user: false, engineer: false, admin: true },
];

function Cell({ allowed }: { allowed: boolean }) {
  return allowed ? (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">✓</span>
  ) : (
    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-muted text-muted-foreground">—</span>
  );
}

export function RolesPage() {
  return (
    <div>
      <PageHeader
        title="Role Management"
        description="Capability matrix enforced by the backend. The frontend mirrors it for navigation only."
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-muted-foreground" /> Capabilities by role
          </CardTitle>
          <CardDescription>
            Never trust frontend role information for authorization — every API call is authorized server-side.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground">
                  <th className="pb-2 font-medium">Capability</th>
                  <th className="pb-2 text-center font-medium">User</th>
                  <th className="pb-2 text-center font-medium">Engineer</th>
                  <th className="pb-2 text-center font-medium">Admin</th>
                </tr>
              </thead>
              <tbody>
                {ROLE_MATRIX.map((row) => (
                  <tr key={row.capability} className="border-b last:border-0">
                    <td className="py-2.5">{row.capability}</td>
                    <td className="text-center"><Cell allowed={row.user} /></td>
                    <td className="text-center"><Cell allowed={row.engineer} /></td>
                    <td className="text-center"><Cell allowed={row.admin} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-start gap-3 p-5">
            <UserCheck className="mt-0.5 h-5 w-5 text-primary" />
            <div>
              <p className="font-medium">User</p>
              <p className="text-sm text-muted-foreground">Self-service chat, tickets and knowledge base.</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3 p-5">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-primary" />
            <div>
              <p className="font-medium">Engineer</p>
              <p className="text-sm text-muted-foreground">Approvals, ticket assignment and resolution.</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3 p-5">
            <ScrollText className="mt-0.5 h-5 w-5 text-primary" />
            <div>
              <p className="font-medium">Admin</p>
              <p className="text-sm text-muted-foreground">User management, analytics and audit logs.</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <p className="mt-4 text-xs text-muted-foreground">
        Environment: <Badge variant="outline">{env.VITE_USE_MOCK_API ? "Mock API" : "Live backend"}</Badge>{" "}
        API base URL is configured via <code className="font-mono">VITE_API_BASE_URL</code>.
      </p>
    </div>
  );
}
