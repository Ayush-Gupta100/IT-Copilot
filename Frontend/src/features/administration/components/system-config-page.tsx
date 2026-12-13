import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { env } from "@/utils/env";
import { useToast } from "@/components/ui/use-toast";
import { Settings2 } from "lucide-react";

/**
 * System configuration (read-mostly).
 * Values come from environment variables at build time (see .env.example);
 * runtime changes require a redeploy — the backend owns live configuration.
 * This page documents the effective values for operators.
 */
export function SystemConfigPage() {
  const { toast } = useToast();

  const fields: Array<{ label: string; value: string; env: string }> = [
    { label: "API base URL", value: env.VITE_API_BASE_URL, env: "VITE_API_BASE_URL" },
    { label: "Application name", value: env.VITE_APP_NAME, env: "VITE_APP_NAME" },
    { label: "Application URL", value: env.VITE_APP_URL, env: "VITE_APP_URL" },
    { label: "Mock API mode", value: env.VITE_USE_MOCK_API ? "Enabled (temporary dev adapter)" : "Disabled (live backend)", env: "VITE_USE_MOCK_API" },
    { label: "SSE streaming", value: env.VITE_SSE_ENABLED ? "Enabled" : "Disabled", env: "VITE_SSE_ENABLED" },
    { label: "Default page size", value: String(env.VITE_DEFAULT_PAGE_SIZE), env: "VITE_DEFAULT_PAGE_SIZE" },
    { label: "Max file size (MB)", value: String(env.VITE_MAX_FILE_SIZE_MB), env: "VITE_MAX_FILE_SIZE_MB" },
    { label: "Allowed file types", value: env.VITE_ALLOWED_FILE_TYPES.join(", ").toUpperCase(), env: "VITE_ALLOWED_FILE_TYPES" },
  ];

  return (
    <div>
      <PageHeader
        title="System Configuration"
        description="Effective frontend configuration (build-time environment). Backend-owned settings are managed server-side."
        actions={
          <Badge variant={env.VITE_USE_MOCK_API ? "warning" : "success"}>
            {env.VITE_USE_MOCK_API ? "Mock API" : "Live backend"}
          </Badge>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings2 className="h-4 w-4 text-muted-foreground" /> Environment variables
          </CardTitle>
          <CardDescription>
            Mirrors <code className="font-mono">.env.example</code>. Changing these requires a
            rebuild/redeploy of the frontend.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {fields.map((field) => (
            <div key={field.env} className="grid items-center gap-2 sm:grid-cols-[200px_1fr]">
              <Label>{field.label}</Label>
              <div className="flex items-center gap-2">
                <Input readOnly value={field.value} className="font-mono text-xs" aria-label={field.env} />
                <code className="hidden shrink-0 text-xs text-muted-foreground lg:block">{field.env}</code>
              </div>
            </div>
          ))}

          <div className="border-t pt-4">
            <Button
              variant="outline"
              onClick={() =>
                toast({
                  title: "Configuration is read-only",
                  description: "Frontend config is build-time. Backend settings are managed on the server.",
                })
              }
            >
              Request change
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
