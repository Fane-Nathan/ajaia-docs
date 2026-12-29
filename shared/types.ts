export type SharePermission = "viewer" | "editor";
export type AccessLevel = "owner" | SharePermission;

export const SUPPORTED_IMPORT_EXTENSIONS = [".md", ".txt", ".docx"] as const;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB

export interface User {
  id: string;
  email: string;
  name: string;
  roleTitle: string;
  avatarColor: string;
}

export interface DocumentShare {
  id: string;
  documentId: string;
  userId: string;
  email: string;
  name: string;
  roleTitle: string;
  avatarColor: string;
  permission: SharePermission;
  createdAt: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  excerpt: string;
  wordCount: number;
  owner: User;
  access: AccessLevel;
  shareCount: number;
  sourceFilename: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentDetail extends DocumentSummary {
  contentHtml: string;
  /** Changes whenever the text does. Sent back with an edit, it shows which text that edit was based on. */
  revision: string;
  shares: DocumentShare[];
}

export interface DocumentVersion {
  id: string;
  documentId: string;
  title: string;
  contentHtml: string;
  wordCount: number;
  summary: string;
  author: Pick<User, "id" | "name" | "email" | "avatarColor">;
  createdAt: string;
}

/** Two people changed the same text. One version stays in the document, and the other goes to its history. */
export type ConflictChoice = "keep-mine" | "keep-theirs";

export interface DocumentsListResponse {
  owned: DocumentSummary[];
  shared: DocumentSummary[];
}

export interface SessionResponse {
  user: User | null;
  users: User[];
}
