import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Lock, Users, Globe } from "lucide-react";
import { env } from "@/utils/env";

const PERMISSIONS = [
  {
    key: "private",
    label: "Private",
    icon: Lock,
    description: "Only the uploader can access this document. Not visible to the AI retrieval for other users.",
  },
  {
    key: "department",
    label: "Department",
    icon: Users,
    description: "Visible to members of the assigned department and used as a source for their chats.",
  },
  {
    key: "public",
    label: "Everyone (company-wide)",
    icon: Globe,
    description: "Indexed and available as a source for every authenticated user.",
  },
];

export function PermissionsPage() {
  return (
    <div>
      <PageHeader
        title="Document Permissions"
        description="How document visibility scopes work. Permissions are assigned by the backend on upload and enforced during retrieval."
      />

      <div className="grid gap-4 md:grid-cols-3">
        {PERMISSIONS.map((perm) => (
          <Card key={perm.key}>
            <CardHeader className="pb-2">
              <div className="flex items-center gap-2">
                <perm.icon className="h-5 w-5 text-primary" />
                <CardTitle className="text-base">{perm.label}</CardTitle>
              </div>
            </CardHeader>
            <CardContent>
              <p className="text-sm text-muted-foreground">{perm.description}</p>
              <Badge variant="outline" className="mt-3 font-mono text-xs">{perm.key}</Badge>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>Enforcement notes</CardTitle>
          <CardDescription>These rules are enforced server-side during retrieval — the frontend never filters by permission alone.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>· The backend checks the requester’s role and department before returning document chunks to the agent.</p>
          <p>· Private documents uploaded by one user are never cited in another user’s answers.</p>
          <p>· Admins can re-scope a document; changes are recorded in the audit log.</p>
          <p className="pt-2">
            Allowed upload types:{" "}
            <Badge variant="secondary">{env.VITE_ALLOWED_FILE_TYPES.map((t) => t.toUpperCase()).join(", ")}</Badge>{" "}
            · Max size: <Badge variant="secondary">{env.VITE_MAX_FILE_SIZE_MB} MB</Badge>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
