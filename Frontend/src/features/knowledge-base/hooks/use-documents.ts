import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { documentApi } from "@/services/document-api";
import { QUERY_KEYS, env } from "@/utils/env";
import type { QueryParams } from "@/types";
import { useToast } from "@/components/ui/use-toast";

/** Validates a file against allowed types + max size (mirrors backend rules). */
export function validateDocumentFile(file: File): string | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!env.VITE_ALLOWED_FILE_TYPES.includes(ext)) {
    return `Only ${env.VITE_ALLOWED_FILE_TYPES.map((t) => t.toUpperCase()).join(", ")} files are supported.`;
  }
  const maxBytes = env.VITE_MAX_FILE_SIZE_MB * 1024 * 1024;
  if (file.size > maxBytes) {
    return `File exceeds the ${env.VITE_MAX_FILE_SIZE_MB} MB limit.`;
  }
  return null;
}

export function useDocuments(params?: QueryParams) {
  return useQuery({
    queryKey: QUERY_KEYS.documents.list(params),
    queryFn: () => documentApi.list(params),
    staleTime: 15_000,
    refetchInterval: (query) => {
      // Poll while any document is still processing/indexing.
      const data = query.state.data;
      const hasProcessing = data?.data.some((d) => d.status === "processing" || d.status === "uploaded");
      return hasProcessing ? 3000 : false;
    },
  });
}

export function useUploadDocument() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: ({ file, title, department, classification }: {
      file: File; title?: string; department?: string; classification?: string;
    }) => documentApi.upload(file, title, undefined, { department, classification }),
    onSuccess: (doc) => {
      toast({
        title: "Document uploaded",
        description: `"${doc.title}" is being processed and indexed.`,
      });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: () => toast({ title: "Upload failed", variant: "destructive" }),
  });
}

export function useDeleteDocument() {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  return useMutation({
    mutationFn: (id: string) => documentApi.remove(id),
    onSuccess: () => {
      toast({ title: "Document deleted" });
      void queryClient.invalidateQueries({ queryKey: ["documents"] });
    },
    onError: () => toast({ title: "Delete failed", variant: "destructive" }),
  });
}
