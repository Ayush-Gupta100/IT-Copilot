import { useRef, useState } from "react";
import { UploadCloud, FileText, X, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatFileSize } from "@/utils/formatters";
import { env } from "@/utils/env";
import { validateDocumentFile } from "../hooks/use-documents";
import { useToast } from "@/components/ui/use-toast";

interface Props {
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}

/**
 * Drag-and-drop upload zone for PDF / DOCX / TXT documents.
 * Validates type + size client-side (backend re-validates).
 */
export function DocumentDropzone({ onFiles, disabled }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [pending, setPending] = useState<File[]>([]);
  const { toast } = useToast();

  const accept = env.VITE_ALLOWED_FILE_TYPES.map((t) => `.${t}`).join(",");

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    const files = Array.from(fileList);
    const valid: File[] = [];
    for (const file of files) {
      const error = validateDocumentFile(file);
      if (error) {
        toast({ title: "File rejected", description: `${file.name}: ${error}`, variant: "destructive" });
      } else {
        valid.push(file);
      }
    }
    if (valid.length > 0) {
      setPending((prev) => [...valid, ...prev]);
      onFiles(valid);
    }
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        aria-label="Upload documents"
        onClick={() => !disabled && inputRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !disabled) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          if (!disabled) handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors",
          dragActive
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary/50 hover:bg-muted/40",
          disabled && "pointer-events-none opacity-50",
        )}
      >
        <UploadCloud className="mb-3 h-10 w-10 text-muted-foreground" />
        <p className="text-sm font-medium">
          Drag & drop documents here, or <span className="text-primary underline">browse</span>
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {env.VITE_ALLOWED_FILE_TYPES.map((t) => t.toUpperCase()).join(", ")} · max{" "}
          {env.VITE_MAX_FILE_SIZE_MB} MB each
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={accept}
          className="hidden"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {pending.length > 0 && (
        <ul className="mt-3 space-y-2">
          {pending.map((file) => (
            <li
              key={`${file.name}-${file.size}-${file.lastModified}`}
              className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2 text-sm"
            >
              <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{file.name}</span>
              <span className="text-xs text-muted-foreground">{formatFileSize(file.size)}</span>
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              <button
                type="button"
                aria-label={`Remove ${file.name}`}
                className="text-muted-foreground hover:text-foreground"
                onClick={() =>
                  setPending((prev) =>
                    prev.filter((f) => !(f.name === file.name && f.lastModified === file.lastModified)),
                  )
                }
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
