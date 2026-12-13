import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { approvalApi } from "@/services/approval-api";
import { QUERY_KEYS } from "@/utils/env";
import type { Approval } from "@/types";
import { useToast } from "@/components/ui/use-toast";

/** Pending approvals list (used by the Approval Center page + sidebar badge). */
export function usePendingApprovals() {
  return useQuery({
    queryKey: QUERY_KEYS.approvals.pending,
    queryFn: () => approvalApi.pending(),
    staleTime: 15_000,
  });
}

/**
 * Count of pending approvals for the sidebar/header badge.
 * Returns undefined while loading so the badge doesn't flash "0".
 */
export function usePendingApprovalsCount() {
  const query = usePendingApprovals();
  return {
    ...query,
    data: query.data?.total,
  };
}

/** Paginated approval list with optional status filter. */
export function useApprovals(params?: { page?: number; pageSize?: number; status?: string }) {
  return useQuery({
    queryKey: QUERY_KEYS.approvals.list(params),
    queryFn: () => approvalApi.list(params),
    staleTime: 15_000,
  });
}

export function useApproveApproval() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (id: string) => approvalApi.approve(id),
    onSuccess: (approval: Approval) => {
      toast({
        title: "Approved",
        description: `${approval.operation} approved. The backend will execute it.`,
      });
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
    },
    onError: () => toast({ title: "Approval failed", variant: "destructive" }),
  });
}

export function useRejectApproval() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason?: string }) => approvalApi.reject(id, reason),
    onSuccess: (approval: Approval) => {
      toast({ title: "Rejected", description: `${approval.operation} rejected.` });
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.dashboard });
    },
    onError: () => toast({ title: "Rejection failed", variant: "destructive" }),
  });
}
