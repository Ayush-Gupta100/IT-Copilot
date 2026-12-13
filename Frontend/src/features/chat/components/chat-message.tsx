import { Bot, User, ThumbsUp, ThumbsDown, RotateCcw, AlertTriangle, ShieldCheck, Check, X, Wrench } from "lucide-react";
import { Link } from "react-router-dom";
import { cn } from "@/lib/utils";
import { MarkdownContent } from "./markdown-content";
import { SourceCitations } from "./source-citations";
import { TypingDots } from "./agent-status";
import { useSubmitFeedback } from "../hooks/use-chat";
import { useApproveApproval, useRejectApproval } from "@/features/approvals/hooks/use-approvals";
import { RiskBadge } from "@/features/approvals/components/approval-badges";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { formatPercent, timeAgo } from "@/utils/formatters";
import type { ChatMessage } from "@/types";

interface Props {
  message: ChatMessage;
  onRetry?: (content: string) => void;
  lastUserContent?: string;
}

const TOOL_STATUS_STYLES: Record<string, string> = {
  running: "bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300",
  completed: "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300",
  failed: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
  waiting_approval: "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300",
};

export function ChatMessageBubble({ message, onRetry, lastUserContent }: Props) {
  const isUser = message.role === "user";
  const feedback = useSubmitFeedback();
  const approve = useApproveApproval();
  const reject = useRejectApproval();

  const handleFeedback = (value: "up" | "down") => {
    if (message.feedback === value) return;
    feedback.mutate({ conversationId: message.conversationId, messageId: message.id, feedback: value });
  };

  if (isUser) {
    return (
      <div className="flex justify-end gap-3">
        <div className="max-w-[85%] sm:max-w-[75%]">
          <div className="rounded-2xl rounded-br-sm bg-primary px-4 py-3 text-primary-foreground shadow-sm">
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{message.content}</p>
          </div>
          <p className="mt-1 text-right text-xs text-muted-foreground">{timeAgo(message.createdAt)}</p>
        </div>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <User className="h-4 w-4" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
        <Bot className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="rounded-2xl rounded-tl-sm border bg-card px-4 py-3 shadow-sm">
          {message.content ? (
            <MarkdownContent content={message.content} />
          ) : (
            <TypingDots />
          )}
          {message.isStreaming && <span className="ml-1 inline-block h-4 w-2 animate-pulse bg-primary/70 align-middle" />}

          {/* Confidence (only when supplied by backend) */}
          {message.confidence != null && !message.isStreaming && (
            <div className="mt-3 flex items-center gap-2 text-xs text-muted-foreground">
              <span>Confidence</span>
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full",
                    message.confidence >= 0.8 ? "bg-emerald-500" : message.confidence >= 0.5 ? "bg-amber-500" : "bg-red-500",
                  )}
                  style={{ width: `${Math.round(message.confidence * 100)}%` }}
                />
              </div>
              <span>{formatPercent(message.confidence)}</span>
            </div>
          )}

          {/* Tool executions */}
          {message.toolExecutions && message.toolExecutions.length > 0 && (
            <div className="mt-3 space-y-1.5">
              {message.toolExecutions.map((tool) => (
                <div
                  key={tool.id}
                  className="flex items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs"
                >
                  <Wrench className="h-3.5 w-3.5 text-muted-foreground" />
                  <code className="font-mono">{tool.name}</code>
                  <span className={cn("ml-auto rounded-full px-2 py-0.5 font-medium", TOOL_STATUS_STYLES[tool.status] ?? TOOL_STATUS_STYLES.running)}>
                    {tool.status === "waiting_approval" ? "Waiting approval" : tool.status}
                  </span>
                </div>
              ))}
            </div>
          )}

          {/* Approval request (inline) */}
          {message.approvalRequest && message.approvalRequest.status === "pending" && (
            <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 dark:border-amber-800 dark:bg-amber-950/40">
              <div className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-amber-600" />
                <span className="text-sm font-medium">Approval required</span>
                <RiskBadge riskLevel={message.approvalRequest.riskLevel} />
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Operation <code className="font-mono">{message.approvalRequest.operation}</code> needs a
                human reviewer before it can run.
              </p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => approve.mutate(message.approvalRequest!.id)} disabled={approve.isPending}>
                  <Check className="h-3.5 w-3.5" /> Approve
                </Button>
                <Button size="sm" variant="outline" onClick={() => reject.mutate({ id: message.approvalRequest!.id })} disabled={reject.isPending}>
                  <X className="h-3.5 w-3.5" /> Reject
                </Button>
              </div>
            </div>
          )}
          {message.approvalRequest && message.approvalRequest.status !== "pending" && (
            <div className="mt-3">
              <Badge variant={message.approvalRequest.status === "approved" ? "success" : "destructive"}>
                {message.approvalRequest.status === "approved" ? "Approved" : "Rejected"}:{" "}
                <code className="font-mono">{message.approvalRequest.operation}</code>
              </Badge>
            </div>
          )}

          {/* Escalation notification */}
          {message.escalation?.escalated && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-orange-300 bg-orange-50 p-3 text-sm dark:border-orange-800 dark:bg-orange-950/40">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />
              <div>
                <p className="font-medium">Escalated to IT support</p>
                <p className="text-muted-foreground">
                  {message.escalation.reason ?? "This request was escalated for human assistance."}
                </p>
                {message.escalation.ticketId && (
                  <Link to={`/tickets/${message.escalation.ticketId}`} className="font-medium text-primary hover:underline">
                    View ticket
                  </Link>
                )}
              </div>
            </div>
          )}

          {/* Sources */}
          {message.sources && message.sources.length > 0 && (
            <SourceCitations sources={message.sources} />
          )}
        </div>

        {/* Footer: time + feedback + retry */}
        <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
          <span>{timeAgo(message.createdAt)}</span>
          {!message.isStreaming && (
            <>
              <span aria-hidden>·</span>
              <button
                type="button"
                onClick={() => handleFeedback("up")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground",
                  message.feedback === "up" && "text-emerald-600",
                )}
                aria-label="Helpful"
                aria-pressed={message.feedback === "up"}
              >
                <ThumbsUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleFeedback("down")}
                className={cn(
                  "inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground",
                  message.feedback === "down" && "text-destructive",
                )}
                aria-label="Not helpful"
                aria-pressed={message.feedback === "down"}
              >
                <ThumbsDown className="h-3.5 w-3.5" />
              </button>
              {lastUserContent && onRetry && (
                <button
                  type="button"
                  onClick={() => onRetry(lastUserContent)}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Retry
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
