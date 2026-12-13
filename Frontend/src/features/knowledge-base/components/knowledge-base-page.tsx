import { useState } from "react";
import { Search, Trash2, FileText, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/common/error-state";
import { EmptyState } from "@/components/common/empty-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DocumentDropzone } from "./document-dropzone";
import { DocumentStatusBadge, PermissionBadge } from "./document-badges";
import { useDocuments, useUploadDocument, useDeleteDocument } from "../hooks/use-documents";
import { useAuthStore, isEngineerOrAdmin } from "@/stores/auth-store";
import { env } from "@/utils/env";
import { formatDateTime, formatFileSize } from "@/utils/formatters";
import type { KnowledgeDocument } from "@/types";

function DocumentRow({ doc }: { doc: KnowledgeDocument }) {
  const deleteDocument = useDeleteDocument();
  const user = useAuthStore((s) => s.user);
  const canDelete = !user || user.role === "admin" || doc.uploadedBy === user.id;
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
        <FileText className="h-5 w-5 text-muted-foreground" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{doc.title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {doc.fileName} · {formatFileSize(doc.fileSize)} · {doc.fileType.toUpperCase()}
          {doc.chunkCount != null && doc.status === "indexed" ? ` · ${doc.chunkCount} chunks` : ""}
        </p>
        <p className="text-xs text-muted-foreground">
          Uploaded by {doc.uploadedByName ?? "Unknown"} · {formatDateTime(doc.createdAt)}
        </p>
        {(doc.status === "processing" || doc.status === "uploaded") && (
          <div className="mt-2 flex items-center gap-2">
            <Progress value={doc.indexingProgress ?? 0} className="max-w-[220px]" />
            <span className="text-xs text-muted-foreground">{doc.indexingProgress ?? 0}% indexed</span>
          </div>
        )}
      </div>
      <PermissionBadge permission={doc.permission} />
      <DocumentStatusBadge status={doc.status} />
      {canDelete && (
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setConfirmOpen(true)}
          aria-label={`Delete ${doc.title}`}
          className="text-muted-foreground hover:text-destructive"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document?</AlertDialogTitle>
            <AlertDialogDescription>
              “{doc.title}” and its indexed content will be permanently removed from the
              knowledge base. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteDocument.mutate(doc.id)}
            >
              {deleteDocument.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function KnowledgeBasePage() {
  const [search, setSearch] = useState("");
  const [uploadDepartment, setUploadDepartment] = useState("");
  const [uploadClassification, setUploadClassification] = useState("PUBLIC");
  const [departmentFilter, setDepartmentFilter] = useState("");
  const upload = useUploadDocument();
  const user = useAuthStore((s) => s.user);
  const canUpload = !user || env.VITE_USE_MOCK_API || isEngineerOrAdmin(user);
  const { data, isPending, isError, refetch } = useDocuments({
    search: search || undefined,
    page: 1,
    pageSize: 50,
  });

  const departments = data
    ? Array.from(new Set(data.data.map((d) => d.department).filter((d): d is string => Boolean(d))))
    : [];
  const filteredDocs = data
    ? data.data.filter((d) =>
        departmentFilter === ""
          ? true
          : departmentFilter === "__none__"
            ? !d.department
            : d.department === departmentFilter)
    : [];

  const handleFiles = (files: File[]) => {
    for (const file of files) {
      upload.mutate({
        file,
        department: uploadDepartment.trim() || undefined,
        classification: uploadClassification,
      });
    }
  };

  return (
    <div>
      <PageHeader
        title="Knowledge Base"
        description="Upload IT documentation so the AI assistant can answer with verified sources."
      />

      {canUpload && (
        <>
          <div className="mb-3 flex flex-wrap gap-3">
            <Input
              placeholder="Department (e.g. IT) — blank = yours"
              value={uploadDepartment}
              onChange={(e) => setUploadDepartment(e.target.value)}
              className="max-w-xs"
              aria-label="Upload department"
            />
            <select
              value={uploadClassification}
              onChange={(e) => setUploadClassification(e.target.value)}
              className="flex h-10 rounded-md border border-input bg-background px-3 text-sm"
              aria-label="Classification"
            >
              <option value="PUBLIC">Public — all staff</option>
              <option value="INTERNAL">Internal — department only</option>
              <option value="CONFIDENTIAL">Confidential — department only</option>
              <option value="RESTRICTED">Restricted — admins only</option>
            </select>
          </div>
          <DocumentDropzone onFiles={handleFiles} disabled={upload.isPending} />
        </>
      )}

      <div className="mt-6 flex flex-wrap gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search documents…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            aria-label="Search documents"
          />
        </div>
        <select
          value={departmentFilter}
          onChange={(e) => setDepartmentFilter(e.target.value)}
          className="flex h-10 rounded-md border border-input bg-background px-3 text-sm"
          aria-label="Filter by department"
        >
          <option value="">All departments</option>
          {departments.map((dept) => (
            <option key={dept} value={dept}>{dept}</option>
          ))}
          <option value="__none__">No department</option>
        </select>
      </div>

      <div className="mt-4">
        {isPending && (
          <div className="space-y-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[72px] w-full" />
            ))}
          </div>
        )}

        {isError && <ErrorState onRetry={() => void refetch()} />}

        {data && data.data.length === 0 && (
          <EmptyState
            title="No documents yet"
            description="Upload a PDF, DOCX or TXT file to start building the knowledge base."
            icon={<FileText className="h-10 w-10" />}
          />
        )}

        {data && data.data.length > 0 && filteredDocs.length === 0 && (
          <EmptyState
            title="No documents in this department"
            description="Try a different department filter."
            icon={<FileText className="h-10 w-10" />}
          />
        )}

        {filteredDocs.length > 0 && (
          <Card>
            <CardContent className="divide-y p-0">
              {filteredDocs.map((doc) => (
                <DocumentRow key={doc.id} doc={doc} />
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
