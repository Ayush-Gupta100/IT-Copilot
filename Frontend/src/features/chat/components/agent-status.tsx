import { Loader2, Search, FileSearch, PenLine, ShieldCheck, PlayCircle, ArrowUpCircle, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { AGENT_STATUS_LABELS } from "@/utils/env";
import type { AgentStatus } from "@/types";

const STATUS_ICONS: Record<AgentStatus, React.ComponentType<{ className?: string }>> = {
  understanding_request: Loader2,
  searching_knowledge_base: Search,
  retrieving_documents: FileSearch,
  generating_response: PenLine,
  waiting_for_approval: ShieldCheck,
  executing_operation: PlayCircle,
  escalating_request: ArrowUpCircle,
  idle: CheckCircle2,
  completed: CheckCircle2,
  failed: XCircle,
};

/**
 * Displays the current agent execution state.
 * IMPORTANT: statuses come ONLY from backend SSE events — the frontend
 * never invents agent states (see use-chat.ts).
 */
export function AgentStatusIndicator({
  status,
  detail,
  isStreaming,
}: {
  status: AgentStatus | null;
  detail?: string;
  isStreaming: boolean;
}) {
  if (!isStreaming && !status) return null;

  const label = status ? (AGENT_STATUS_LABELS[status] ?? status) : "Working…";
  const Icon = status ? (STATUS_ICONS[status] ?? Loader2) : Loader2;
  const isActive = isStreaming && status !== "completed" && status !== "failed";

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "mb-3 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm",
        status === "waiting_for_approval" && "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200",
        status === "failed" && "border-destructive/40 bg-destructive/10 text-destructive",
        status === "completed" && "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200",
        (!status || (status !== "waiting_for_approval" && status !== "failed" && status !== "completed")) &&
          "border-primary/30 bg-primary/5 text-primary",
      )}
    >
      <Icon className={cn("h-4 w-4", isActive && "animate-spin")} />
      <span className="font-medium">{label}</span>
      {detail && <span className="text-xs opacity-80">· {detail}</span>}
    </div>
  );
}

/** Animated typing dots shown while the assistant is generating. */
export function TypingDots() {
  return (
    <span className="inline-flex items-center gap-1" aria-label="Assistant is typing">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground/60"
          style={{ animationDelay: `${i * 150}ms` }}
        />
      ))}
    </span>
  );
}
