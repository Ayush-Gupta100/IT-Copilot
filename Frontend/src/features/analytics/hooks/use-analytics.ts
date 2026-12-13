import { useQuery } from "@tanstack/react-query";
import { adminApi } from "@/services/admin-api";
import { QUERY_KEYS } from "@/utils/env";

export function useAnalytics() {
  return useQuery({
    queryKey: QUERY_KEYS.analytics,
    queryFn: () => adminApi.analytics(),
    staleTime: 60_000,
  });
}
