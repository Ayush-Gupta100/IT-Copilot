import { useState } from "react";
import { Check, X, Loader2, ShieldAlert } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/common/error-state";
import { EmptyState } from "@/components/common/empty-state";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useApprovals, useApproveApproval, useRejectApproval } from "../hooks/use-approvals";
import { useAuthStore } from "@/stores/auth-store";
import { ApprovalStatusBadge, ArgumentsView, RiskBadge } from "./approval-badges";
import { formatDateTime, timeAgo } from "@/utils/formatters";
import type { Approval } from "@/types";

function ApprovalCard({ approval }: { approval: Approval }) {
  const approve = useApproveApproval();
  const reject = useRejectApproval();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");
  const currentUserId = useAuthStore((s) => s.user?.id);
  const isOwnRequest = Boolean(currentUserId) && approval.requestedBy === currentUserId;

  const handleReject = () => {
    reject.mutate(
      { id: approval.id, reason: reason || undefined },
      { onSuccess: () => setRejectOpen(false) },
    );
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <CardTitle className="text-base">
            <code className="font-mono text-sm">{approval.operation}</code>
          </CardTitle>
          <RiskBadge riskLevel={approval.riskLevel} />
          <ApprovalStatusBadge status={approval.status} />
        </div>
        {approval.description && (
          <CardDescription>{approval.description}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Requested by</dt>
            <dd className="font-medium">{approval.requestedByName ?? approval.requestedBy}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Requested</dt>
            <dd>{formatDateTime(approval.createdAt)} ({timeAgo(approval.createdAt)})</dd>
          </div>
          {approval.reviewedByName && (
            <>
              <div>
                <dt className="text-muted-foreground">Reviewed by</dt>
                <dd className="font-medium">{approval.reviewedByName}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Reviewed at</dt>
                <dd>{approval.reviewedAt ? formatDateTime(approval.reviewedAt) : "—"}</dd>
              </div>
            </>
          )}
        </dl>

        <div>
          <p className="mb-2 text-sm font-medium">Requested arguments</p>
          <div className="rounded-lg border bg-muted/40 p-3">
            <ArgumentsView args={approval.requestedArguments} />
          </div>
        </div>

        {approval.rejectionReason && (
          <p className="text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Rejection reason:</span>{" "}
            {approval.rejectionReason}
          </p>
        )}

        {approval.status === "pending" && isOwnRequest && (
          <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
            You requested this, so you cannot approve or reject it yourself. Please ask an IT
            engineer or administrator (a different account) to review it.
          </p>
        )}

        {approval.status === "pending" && !isOwnRequest && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button onClick={() => approve.mutate(approval.id)} disabled={approve.isPending}>
              {approve.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
              Approve
            </Button>
            <Button variant="outline" onClick={() => setRejectOpen(true)} disabled={reject.isPending}>
              <X className="h-4 w-4" /> Reject
            </Button>
          </div>
        )}
      </CardContent>

      {/* Reject dialog with optional reason */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject request</DialogTitle>
            <DialogDescription>
              The operation <code className="font-mono">{approval.operation}</code> will not be
              executed. Optionally tell the requester why.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="reject-reason">Reason (optional)</Label>
            <Textarea
              id="reject-reason"
              rows={3}
              placeholder="e.g. Needs change-management approval first"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
            <Button variant="destructive" onClick={handleReject} disabled={reject.isPending}>
              {reject.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function ApprovalList({ status }: { status: string }) {
  const { data, isPending, isError, refetch } = useApprovals({ status, page: 1, pageSize: 50 });

  if (isPending) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-48 w-full" />
        ))}
      </div>
    );
  }
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!data || data.data.length === 0) {
    return (
      <EmptyState
        title={status === "pending" ? "No pending approvals" : "No approvals here"}
        description={
          status === "pending"
            ? "When the AI agent requests a sensitive operation, it will appear here for review."
            : "Approved and rejected requests will show up in the history."
        }
        icon={<ShieldAlert className="h-10 w-10" />}
      />
    );
  }
  return (
    <div className="space-y-4">
      {data.data.map((approval) => (
        <ApprovalCard key={approval.id} approval={approval} />
      ))}
    </div>
  );
}

export function ApprovalsPage() {
  const { data: pending } = useApprovals({ status: "pending", page: 1, pageSize: 1 });

  return (
    <div>
      <PageHeader
        title="Approval Center"
        description="Review sensitive operations requested by the AI agent. Approving records your decision — execution happens on the backend, never in the browser."
        actions={
          pending && pending.total > 0 ? (
            <Badge variant="warning">{pending.total} pending</Badge>
          ) : undefined
        }
      />

      <Tabs defaultValue="pending">
        <TabsList>
          <TabsTrigger value="pending">Pending</TabsTrigger>
          <TabsTrigger value="approved">Approved</TabsTrigger>
          <TabsTrigger value="rejected">Rejected</TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="mt-4">
          <ApprovalList status="pending" />
        </TabsContent>
        <TabsContent value="approved" className="mt-4">
          <ApprovalList status="approved" />
        </TabsContent>
        <TabsContent value="rejected" className="mt-4">
          <ApprovalList status="rejected" />
        </TabsContent>
      </Tabs>
    </div>
  );
}
