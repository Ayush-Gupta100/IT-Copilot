import { NavLink, useNavigate, useParams } from "react-router-dom";
import { Plus, MessageSquare, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { useConversations, useCreateConversation } from "../hooks/use-chat";
import { timeAgo } from "@/utils/formatters";
import { cn } from "@/lib/utils";
import { ROUTES } from "@/utils/env";

/** Conversation history sidebar (desktop column / mobile drawer content). */
export function ConversationSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { data, isPending } = useConversations();
  const createConversation = useCreateConversation();
  const navigate = useNavigate();
  const { conversationId } = useParams<{ conversationId: string }>();

  const handleNew = () => {
    createConversation.mutate(undefined, {
      onSuccess: () => onNavigate?.(),
    });
  };

  return (
    <div className="flex h-full flex-col bg-muted/40">
      <div className="p-3">
        <Button className="w-full" onClick={handleNew} disabled={createConversation.isPending}>
          {createConversation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Plus className="h-4 w-4" />
          )}
          New conversation
        </Button>
      </div>

      <ScrollArea className="flex-1 px-3 pb-3">
        {isPending && (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        )}

        {data && data.data.length === 0 && (
          <p className="px-2 py-6 text-center text-sm text-muted-foreground">
            No conversations yet. Start a new one above.
          </p>
        )}

        <nav className="space-y-1" aria-label="Conversation history">
          {data?.data.map((conv) => {
            const isActive = conv.id === conversationId;
            return (
              <NavLink
                key={conv.id}
                to={`/chat/${conv.id}`}
                onClick={onNavigate}
                className={cn(
                  "flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-sm transition-colors",
                  isActive
                    ? "bg-background font-medium shadow-sm"
                    : "text-muted-foreground hover:bg-background/60 hover:text-foreground",
                )}
              >
                <MessageSquare className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{conv.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {timeAgo(conv.updatedAt)}
                    {conv.messageCount != null ? ` · ${conv.messageCount} messages` : ""}
                  </span>
                </span>
              </NavLink>
            );
          })}
        </nav>
      </ScrollArea>

      <div className="border-t p-3">
        <Button variant="ghost" size="sm" className="w-full" onClick={() => void navigate(ROUTES.DASHBOARD)}>
          Back to dashboard
        </Button>
      </div>
    </div>
  );
}
