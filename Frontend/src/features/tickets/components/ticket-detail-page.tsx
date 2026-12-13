import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/common/error-state";
import { Separator } from "@/components/ui/separator";
import { useTicket, useUpdateTicket } from "../hooks/use-tickets";
import { TicketStatusBadge, TicketPriorityBadge } from "./ticket-badges";
import { updateTicketSchema, type UpdateTicketFormValues } from "../schemas";
import { formatDateTime, timeAgo } from "@/utils/formatters";
import { ROUTES } from "@/utils/env";
import { useAuthStore, isEngineerOrAdmin } from "@/stores/auth-store";

export function TicketDetailPage() {
  const { ticketId } = useParams<{ ticketId: string }>();
  const { data: ticket, isPending, isError, refetch } = useTicket(ticketId);
  const updateTicket = useUpdateTicket();
  const user = useAuthStore((s) => s.user);
  const canEdit = isEngineerOrAdmin(user);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { isDirty },
  } = useForm<UpdateTicketFormValues>({
    resolver: zodResolver(updateTicketSchema),
    defaultValues: { status: "open", priority: "medium" },
  });

  useEffect(() => {
    if (ticket) {
      reset({
        status: ticket.status,
        priority: ticket.priority,
        assignedTo: ticket.assignedTo ?? "",
        resolutionNotes: ticket.resolutionNotes ?? "",
      });
    }
  }, [ticket, reset]);

  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !ticket) {
    return (
      <div>
        <Button variant="ghost" size="sm" asChild className="mb-4">
          <Link to={ROUTES.TICKETS}><ArrowLeft className="h-4 w-4" /> Back to tickets</Link>
        </Button>
        <ErrorState title="Ticket not found" message="This ticket may have been deleted." onRetry={() => void refetch()} />
      </div>
    );
  }

  const onSubmit = (values: UpdateTicketFormValues) => {
    updateTicket.mutate({
      id: ticket.id,
      payload: {
        status: values.status,
        priority: values.priority,
        assignedTo: values.assignedTo ? values.assignedTo : null,
        resolutionNotes: values.resolutionNotes || null,
      },
    });
  };

  return (
    <div>
      <Button variant="ghost" size="sm" asChild className="mb-2">
        <Link to={ROUTES.TICKETS}><ArrowLeft className="h-4 w-4" /> Back to tickets</Link>
      </Button>

      <PageHeader
        title={ticket.title}
        description={`${ticket.createdByName ?? "Unknown"} · Created ${formatDateTime(ticket.createdAt)} (${timeAgo(ticket.createdAt)})`}
        actions={
          <div className="flex items-center gap-2">
            <TicketPriorityBadge priority={ticket.priority} />
            <TicketStatusBadge status={ticket.status} />
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        {/* Main column */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Description</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="whitespace-pre-wrap text-sm leading-relaxed">{ticket.description}</p>
              {ticket.tags && ticket.tags.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2">
                  {ticket.tags.map((tag) => (
                    <span key={tag} className="rounded-full bg-muted px-2.5 py-0.5 text-xs">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {ticket.resolutionNotes && (
            <Card>
              <CardHeader>
                <CardTitle>Resolution notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-wrap text-sm leading-relaxed">{ticket.resolutionNotes}</p>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>History</CardTitle>
              <CardDescription>Timeline of ticket events</CardDescription>
            </CardHeader>
            <CardContent>
              {ticket.history && ticket.history.length > 0 ? (
                <ol className="relative space-y-4 border-l pl-6">
                  {ticket.history.map((entry) => (
                    <li key={entry.id} className="relative">
                      <span className="absolute -left-[29px] top-1 h-2.5 w-2.5 rounded-full bg-primary" />
                      <p className="text-sm font-medium">{entry.action}</p>
                      <p className="text-xs text-muted-foreground">
                        {entry.actor} · {timeAgo(entry.createdAt)}
                      </p>
                      {entry.details && <p className="mt-1 text-sm text-muted-foreground">{entry.details}</p>}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">No history recorded yet.</p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Side column: assignment / updates */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Status</span>
                <TicketStatusBadge status={ticket.status} />
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Priority</span>
                <TicketPriorityBadge priority={ticket.priority} />
              </div>
              <Separator />
              <div className="flex justify-between">
                <span className="text-muted-foreground">Requested by</span>
                <span className="font-medium">{ticket.createdByName ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Assigned to</span>
                <span className="font-medium">{ticket.assignedToName ?? "Unassigned"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Department</span>
                <span className="font-medium">{ticket.department ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Created</span>
                <span>{formatDateTime(ticket.createdAt)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Last updated</span>
                <span>{timeAgo(ticket.updatedAt)}</span>
              </div>
            </CardContent>
          </Card>

          {canEdit ? (
            <Card>
              <CardHeader>
                <CardTitle>Update ticket</CardTitle>
                <CardDescription>Assign, reprioritise or resolve.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                  <div className="space-y-2">
                    <Label>Status</Label>
                    <Select value={watch("status")} onValueChange={(v) => setValue("status", v as UpdateTicketFormValues["status"], { shouldDirty: true })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="open">Open</SelectItem>
                        <SelectItem value="in_progress">In progress</SelectItem>
                        <SelectItem value="resolved">Resolved</SelectItem>
                        <SelectItem value="closed">Closed</SelectItem>
                        <SelectItem value="escalated">Escalated</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Priority</Label>
                    <Select value={watch("priority")} onValueChange={(v) => setValue("priority", v as UpdateTicketFormValues["priority"], { shouldDirty: true })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="low">Low</SelectItem>
                        <SelectItem value="medium">Medium</SelectItem>
                        <SelectItem value="high">High</SelectItem>
                        <SelectItem value="critical">Critical</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="assignedTo">Assign to (user ID)</Label>
                    <Input id="assignedTo" placeholder="Leave blank to keep the current assignee" {...register("assignedTo")} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="resolutionNotes">Resolution notes</Label>
                    <Textarea id="resolutionNotes" rows={3} placeholder="How was this resolved?" {...register("resolutionNotes")} />
                  </div>
                  <Button type="submit" className="w-full" disabled={!isDirty || updateTicket.isPending}>
                    {updateTicket.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save changes
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-4 text-sm text-muted-foreground">
                Only engineers and admins can update ticket assignment and status. Your
                request is visible to the support team.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
