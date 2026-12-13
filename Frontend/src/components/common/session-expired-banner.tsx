import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/utils/env";

/** Shown when the API client detects an expired session (401 after refresh failure). */
export function SessionExpiredBanner() {
  const sessionExpired = useAuthStore((s) => s.sessionExpired);
  const clearSessionExpired = useAuthStore((s) => s.clearSessionExpired);
  const navigate = useNavigate();

  useEffect(() => {
    if (!sessionExpired) return;
    const t = setTimeout(() => {
      clearSessionExpired();
      void navigate(ROUTES.LOGIN, { replace: true });
    }, 4000);
    return () => clearTimeout(t);
  }, [sessionExpired, clearSessionExpired, navigate]);

  if (!sessionExpired) return null;

  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-3 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0" />
        <span>Your session has expired. Redirecting to sign in…</span>
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          clearSessionExpired();
          void navigate(ROUTES.LOGIN, { replace: true });
        }}
      >
        Sign in now
      </Button>
    </div>
  );
}
