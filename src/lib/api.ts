import type {
  ConflictChoice,
  DocumentDetail,
  DocumentShare,
  DocumentsListResponse,
  DocumentVersion,
  SessionResponse,
  SharePermission,
} from "../../shared/types";

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}

/** The document is gone, or this account isn't allowed to open or change it. Trying again won't help. */
export function isAccessError(error: unknown): boolean {
  return error instanceof ApiError && (error.status === 403 || error.status === 404);
}

/** Somebody else changed the text first. The server refused the save instead of wiping out their work. */
export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && error.status === 409;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  }).catch(() => {
    // The browser's own wording for this is "Failed to fetch".
    throw new ApiError("Ajaia Docs can't be reached. Check your connection.", 0);
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) message = data.error;
    } catch {
      // keep fallback message
    }
    throw new ApiError(message, res.status);
  }

  return (await res.json()) as T;
}

export const api = {
  getSession: () => request<SessionResponse>("/api/session"),

  login: (payload: { email: string; name?: string; roleTitle?: string }) =>
    request<SessionResponse>("/api/session/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>("/api/session/logout", { method: "POST" }),

  listDocs: (q = "") =>
    request<DocumentsListResponse>(q.trim() ? `/api/docs?q=${encodeURIComponent(q.trim())}` : "/api/docs"),

  getDoc: (id: string) => request<DocumentDetail>(`/api/docs/${encodeURIComponent(id)}`),

  createDoc: (payload: { title?: string; contentHtml?: string } = {}) =>
    request<DocumentDetail>("/api/docs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateDoc: (
    id: string,
    payload: {
      title?: string;
      contentHtml?: string;
      basedOn?: string;
      onConflict?: ConflictChoice;
      createSnapshot?: boolean;
      snapshotSummary?: string;
    },
  ) =>
    request<DocumentDetail>(`/api/docs/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  deleteDoc: (id: string) =>
    request<{ ok: boolean }>(`/api/docs/${encodeURIComponent(id)}`, { method: "DELETE" }),

  importFile: (file: File, options?: { mode?: "new" | "append"; documentId?: string }) => {
    const form = new FormData();
    form.append("file", file);
    form.append("mode", options?.mode ?? "new");
    if (options?.documentId) {
      form.append("documentId", options.documentId);
    }
    return request<{ document: DocumentDetail; importedFilename: string; mode: "new" | "append" }>(
      "/api/docs/import",
      {
        method: "POST",
        body: form,
      },
    );
  },

  shareDoc: (documentId: string, email: string, permission: SharePermission) =>
    request<{ shares: DocumentShare[] }>(`/api/docs/${encodeURIComponent(documentId)}/shares`, {
      method: "POST",
      body: JSON.stringify({ email, permission }),
    }),

  revokeShare: (documentId: string, userId: string) =>
    request<{ ok: boolean; shares: DocumentShare[] }>(
      `/api/docs/${encodeURIComponent(documentId)}/shares/${encodeURIComponent(userId)}`,
      { method: "DELETE" },
    ),

  listVersions: (documentId: string) =>
    request<{ versions: DocumentVersion[] }>(`/api/docs/${encodeURIComponent(documentId)}/versions`),

  restoreVersion: (documentId: string, versionId: string) =>
    request<DocumentDetail>(
      `/api/docs/${encodeURIComponent(documentId)}/versions/${encodeURIComponent(versionId)}/restore`,
      { method: "POST" },
    ),

  exportUrl: (documentId: string, format: "md" | "html") =>
    `/api/docs/${encodeURIComponent(documentId)}/export?format=${format}`,
};
