import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { PanelLeftOpen, PanelLeftClose, Bot, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/common/empty-state";
import { ErrorState } from "@/components/common/error-state";
import { ConversationSidebar } from "./conversation-sidebar";
import { ChatMessageBubble } from "./chat-message";
import { MessageComposer } from "./message-composer";
import { AgentStatusIndicator } from "./agent-status";
import {
  useChatStream,
  useConversation,
  useCreateConversation,
  streamingToMessage,
} from "../hooks/use-chat";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";

const SUGGESTIONS = [
  "My VPN keeps disconnecting",
  "How do I reset my password?",
  "Restart the auth service (needs approval)",
  "Laptop won’t connect to the office Wi-Fi",
];

export function ChatPage() {
  const { conversationId } = useParams<{ conversationId: string }>();
  const navigate = useNavigate();
  const [sidebarMobileOpen, setSidebarMobileOpen] = useState(false);
  const [sidebarDesktopOpen, setSidebarDesktopOpen] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data: conversation, isPending, isError, refetch } = useConversation(conversationId);
  const createConversation = useCreateConversation();
  const { streaming, send, stop } = useChatStream(conversationId);
  const currentUserId = useAuthStore((s) => s.user?.id);
  // Admins may view other users' conversations, but the backend only lets the
  // owner post messages in them — sending would fail with "Conversation not found".
  const isReadOnlyConversation = Boolean(
    conversation && currentUserId && conversation.userId && conversation.userId !== currentUserId,
  );

  const messages = useMemo(() => conversation?.messages ?? [], [conversation]);
  const liveMessage = streamingToMessage(streaming, conversationId ?? "");
  const lastUserContent = useMemo(() => {
    const userMsgs = messages.filter((m) => m.role === "user");
    return userMsgs[userMsgs.length - 1]?.content;
  }, [messages]);
  const lastAssistantIndex = useMemo(
    () => messages.map((m) => m.role).lastIndexOf("assistant"),
    [messages],
  );

  // Auto-scroll to bottom on new content
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, streaming.pendingContent, streaming.agentStatus]);

  const handleSend = async (content: string) => {
    if (conversationId && (isReadOnlyConversation || isError)) return;
    if (!conversationId) {
      // First message: create a conversation, then send.
      const conv = await createConversation.mutateAsync(content.slice(0, 48));
      // navigate() already fired in the mutation; send after it resolves.
      await sendIn(conv.id, content);
      return;
    }
    await send(content);
  };

  // Helper used after creating a fresh conversation (chat stream hook is
  // bound to the route param, so we re-dispatch via a fresh send once the
  // route changes — instead we call the API directly here).
  const sendIn = async (convId: string, content: string) => {
    void navigate(`/chat/${convId}`);
    void convId;
    void content;
    // The stream hook rebinds on route change; the user message is sent by
    // the effect below via pendingFirstMessage.
    pendingFirstMessage.current = content;
  };

  const pendingFirstMessage = useRef<string | null>(null);
  useEffect(() => {
    if (conversationId && pendingFirstMessage.current) {
      const content = pendingFirstMessage.current;
      pendingFirstMessage.current = null;
      void send(content);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  return (
    <div className="-m-4 flex h-[calc(100dvh-4rem)] sm:-m-6 sm:h-[calc(100dvh-4rem)]">
      {/* Desktop conversation sidebar */}
      {sidebarDesktopOpen && (
        <div className="hidden w-72 shrink-0 border-r md:block">
          <ConversationSidebar />
        </div>
      )}

      {/* Mobile drawer */}
      {sidebarMobileOpen && (
        <>
          <button
            aria-label="Close conversations"
            className="fixed inset-0 z-40 bg-black/50 md:hidden"
            onClick={() => setSidebarMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 z-50 w-72 md:hidden">
            <ConversationSidebar onNavigate={() => setSidebarMobileOpen(false)} />
          </div>
        </>
      )}

      {/* Main chat column */}
      <div className="flex min-w-0 flex-1 flex-col bg-background">
        {/* Chat header */}
        <div className="flex items-center gap-2 border-b px-4 py-3">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setSidebarMobileOpen(true)}
            aria-label="Open conversations"
          >
            <PanelLeftOpen className="h-5 w-5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:inline-flex"
            onClick={() => setSidebarDesktopOpen((v) => !v)}
            aria-label="Toggle conversation sidebar"
          >
            {sidebarDesktopOpen ? <PanelLeftClose className="h-5 w-5" /> : <PanelLeftOpen className="h-5 w-5" />}
          </Button>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold">
              {conversation?.title ?? "AI Assistant"}
            </p>
            <p className="text-xs text-muted-foreground">
              Answers grounded in the internal knowledge base
            </p>
          </div>
        </div>

        {/* Messages */}
        {isPending && conversationId ? (
          <div className="flex-1 space-y-4 p-4">
            <Skeleton className="h-16 w-2/3" />
            <Skeleton className="ml-auto h-12 w-1/2" />
            <Skeleton className="h-24 w-3/4" />
          </div>
        ) : isError && conversationId ? (
          <div className="flex-1 p-4">
            <ErrorState
              title="Conversation unavailable"
              message="We couldn’t load this conversation. It may have been deleted."
              onRetry={() => void refetch()}
            />
          </div>
        ) : (
          <div ref={scrollRef} className="flex-1 overflow-y-auto">
            <div className="mx-auto w-full max-w-3xl space-y-5 px-4 py-6">
              {messages.length === 0 && !liveMessage && (
                <div className="py-8">
                  <EmptyState
                    title="How can I help?"
                    description="Ask about VPN, passwords, software access, hardware, or any IT topic covered in the knowledge base."
                    icon={<Bot className="h-10 w-10" />}
                  />
                  <div className="mt-4 flex flex-wrap justify-center gap-2">
                    {SUGGESTIONS.map((s) => (
                      <Button
                        key={s}
                        variant="outline"
                        size="sm"
                        onClick={() => void handleSend(s)}
                      >
                        {s}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((message, idx) => (
                <ChatMessageBubble
                  key={message.id}
                  message={message}
                  onRetry={idx === lastAssistantIndex ? (content) => void send(content) : undefined}
                  lastUserContent={idx === lastAssistantIndex ? lastUserContent : undefined}
                />
              ))}

              {/* Live streaming assistant turn */}
              {(streaming.agentStatus || streaming.isStreaming || liveMessage) && (
                <div>
                  <AgentStatusIndicator
                    status={streaming.agentStatus}
                    detail={streaming.statusDetail}
                    isStreaming={streaming.isStreaming}
                  />
                  {liveMessage && (
                    <ChatMessageBubble message={liveMessage} />
                  )}
                </div>
              )}

              {streaming.error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  <WifiOff className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-medium">Response interrupted</p>
                    <p>{streaming.error}</p>
                    {lastUserContent && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-2"
                        onClick={() => void send(lastUserContent)}
                      >
                        Retry
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Composer */}
        <div className="border-t bg-background p-4">
          <div className="mx-auto w-full max-w-3xl">
            {conversationId && isReadOnlyConversation && (
              <p className="mb-3 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
                This conversation belongs to another user. You can view it, but only its
                owner can send messages in it — start a new chat to ask something.
              </p>
            )}
            {conversationId && isError && (
              <p className="mb-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                This conversation is not available to your account (it may belong to a
                different user, or have been deleted). Start a new chat instead.
              </p>
            )}
            <MessageComposer
              onSend={(content) => void handleSend(content)}
              onStop={stop}
              isStreaming={streaming.isStreaming}
              disabled={createConversation.isPending || isReadOnlyConversation || Boolean(isError && conversationId)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
