import { useState } from "react";
import { BookOpen, ChevronDown, ChevronUp, ExternalLink } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatPercent } from "@/utils/formatters";
import type { SourceCitation } from "@/types";

/**
 * Expandable source citations attached to an AI response.
 * Shows document title, relevance score (when supplied by backend) and an
 * excerpt. Clicking a source expands/collapses its detail.
 */
export function SourceCitations({ sources }: { sources: SourceCitation[] }) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  if (sources.length === 0) return null;

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="mt-3">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <BookOpen className="h-3.5 w-3.5" /> Sources ({sources.length})
      </p>
      <div className="space-y-2">
        {sources.map((source, index) => {
          const isOpen = expanded.has(source.id);
          return (
            <div key={source.id} className="overflow-hidden rounded-lg border bg-muted/30">
              <button
                type="button"
                onClick={() => toggle(source.id)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted/50"
                aria-expanded={isOpen}
              >
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate font-medium">{source.title}</span>
                {source.score != null && (
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
                      source.score >= 0.8
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300"
                        : source.score >= 0.5
                          ? "bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300"
                          : "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300",
                    )}
                    title="Relevance score from the retrieval backend"
                  >
                    {formatPercent(source.score)} match
                  </span>
                )}
                {isOpen ? (
                  <ChevronUp className="h-4 w-4 shrink-0 text-muted-foreground" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                )}
              </button>
              {isOpen && (
                <div className="border-t px-3 py-2 text-sm text-muted-foreground">
                  {source.page != null && (
                    <p className="mb-1 text-xs">Page {source.page}</p>
                  )}
                  {source.excerpt ? (
                    <p className="leading-relaxed">“{source.excerpt}”</p>
                  ) : (
                    <p>No excerpt available for this source.</p>
                  )}
                  {source.url && (
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                    >
                      Open document <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
