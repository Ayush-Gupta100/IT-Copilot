import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { KnowledgeBasePage } from "./knowledge-base-page";
import * as docApiModule from "@/services/document-api";

vi.mock("@/services/document-api", () => ({
  documentApi: {
    list: vi.fn(),
    get: vi.fn(),
    upload: vi.fn(),
    remove: vi.fn(),
  },
}));

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <KnowledgeBasePage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const sampleDoc = {
  id: "doc-1",
  title: "VPN Setup Guide",
  fileName: "vpn-setup-guide.pdf",
  fileType: "pdf" as const,
  fileSize: 248320,
  status: "indexed" as const,
  indexingProgress: 100,
  uploadedBy: "u-1",
  uploadedByName: "Evan Engineer",
  permission: "public" as const,
  chunkCount: 42,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
};

describe("KnowledgeBasePage", () => {
  it("lists documents with status and permission badges", async () => {
    vi.mocked(docApiModule.documentApi.list).mockResolvedValue({
      data: [sampleDoc],
      total: 1,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    });
    renderPage();
    expect(await screen.findByText("VPN Setup Guide")).toBeInTheDocument();
    expect(screen.getByText("Indexed")).toBeInTheDocument();
    expect(screen.getByText("Everyone")).toBeInTheDocument();
  });

  it("shows an empty state when there are no documents", async () => {
    vi.mocked(docApiModule.documentApi.list).mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    });
    renderPage();
    expect(await screen.findByText(/no documents yet/i)).toBeInTheDocument();
  });

  it("rejects unsupported file types in the dropzone", async () => {
    vi.mocked(docApiModule.documentApi.list).mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      pageSize: 50,
      totalPages: 1,
    });
    renderPage();
    await screen.findByText(/no documents yet/i);

    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    const badFile = new File(["x"], "malware.exe", { type: "application/octet-stream" });
    fireEvent.change(input, { target: { files: [badFile] } });

    await waitFor(() => {
      expect(docApiModule.documentApi.upload).not.toHaveBeenCalled();
    });
  });
});
