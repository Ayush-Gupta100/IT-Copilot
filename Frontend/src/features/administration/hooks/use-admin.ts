import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { adminApi } from "@/services/admin-api";
import { QUERY_KEYS } from "@/utils/env";
import type { QueryParams, User } from "@/types";
import { useToast } from "@/components/ui/use-toast";

export function useUsers(params?: QueryParams) {
  return useQuery({
    queryKey: ["admin", "users", params],
    queryFn: () => adminApi.users(params),
    staleTime: 30_000,
  });
}

export function useUpdateUserRole() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: User["role"] }) =>
      adminApi.updateUserRole(userId, role),
    onSuccess: () => {
      toast({ title: "Role updated" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: () => toast({ title: "Could not update role", variant: "destructive" }),
  });
}

export function useAuditLogs(params?: QueryParams) {
  return useQuery({
    queryKey: QUERY_KEYS.auditLogs(params),
    queryFn: () => adminApi.auditLogs(params),
    staleTime: 30_000,
  });
}
