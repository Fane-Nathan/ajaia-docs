import type {
  AccessLevel,
  DocumentDetail,
  DocumentShare,
  DocumentSummary,
  DocumentVersion,
  SharePermission,
  User,
} from "../../shared/types";
import { countWords, htmlToPlainText, makeExcerpt, sanitizeHtml } from "./sanitize";

interface UserRow {
  id: string;
  email: string;
  name: string;
  role_title: string;
  avatar_color: string;
  created_at: string;
}

interface DocumentSummaryRow {
  id: string;
  title: string;
  plain_text: string;
  word_count: number;
  source_filename: string | null;
  created_at: string;
  updated_at: string;
  owner_id: string;
  owner_email: string;
  owner_name: string;
  owner_role_title: string;
  owner_avatar_color: string;
  access: AccessLevel;
  share_count: number;
}

interface DocumentDetailRow extends DocumentSummaryRow {
  content_html: string;
}

interface ShareRow {
  id: string;
  document_id: string;
  user_id: string;
  email: string;
  name: string;
  role_title: string;
  avatar_color: string;
  permission: SharePermission;
  created_at: string;
}

interface VersionRow {
  id: string;
  document_id: string;
  title: string;
  content_html: string;
  word_count: number;
  summary: string;
  created_at: string;
  author_id: string;
  author_name: string;
  author_email: string;
  author_avatar_color: string;
}

export const SEEDED_USERS: ReadonlyArray<User> = [
  {
    id: "usr_felix",
    email: "felix@ajaia.dev",
    name: "Felix Surjodinoto",
    roleTitle: "Product Engineering",
    avatarColor: "#3B5BDB",
  },
  {
    id: "usr_maya",
    email: "maya@ajaia.dev",
    name: "Maya Lin",
    roleTitle: "Product Lead",
    avatarColor: "#0CA678",
  },
  {
    id: "usr_alex",
    email: "alex@ajaia.dev",
    name: "Alex Rivera",
    roleTitle: "Operations",
    avatarColor: "#E8590C",
  },
];

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    role_title TEXT NOT NULL,
    avatar_color TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content_html TEXT NOT NULL,
    plain_text TEXT NOT NULL,
    word_count INTEGER NOT NULL DEFAULT 0,
    source_filename TEXT,
    source_mime TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_documents_owner_updated ON documents(owner_id, updated_at DESC)`,
  `CREATE TABLE IF NOT EXISTS document_shares (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission TEXT NOT NULL CHECK (permission IN ('viewer', 'editor')),
    shared_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    UNIQUE(document_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_shares_user ON document_shares(user_id, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_shares_document ON document_shares(document_id)`,
  `CREATE TABLE IF NOT EXISTS document_versions (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    author_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    content_html TEXT NOT NULL,
    word_count INTEGER NOT NULL DEFAULT 0,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_versions_document_created ON document_versions(document_id, created_at DESC)`,
];

function mapUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    roleTitle: row.role_title,
    avatarColor: row.avatar_color,
  };
}

function mapSummary(row: DocumentSummaryRow): DocumentSummary {
  return {
    id: row.id,
    title: row.title,
    excerpt: makeExcerpt(row.plain_text),
    wordCount: Number(row.word_count) || 0,
    owner: {
      id: row.owner_id,
      email: row.owner_email,
      name: row.owner_name,
      roleTitle: row.owner_role_title,
      avatarColor: row.owner_avatar_color,
    },
    access: row.access,
    shareCount: Number(row.share_count) || 0,
    sourceFilename: row.source_filename ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapShare(row: ShareRow): DocumentShare {
  return {
    id: row.id,
    documentId: row.document_id,
    userId: row.user_id,
    email: row.email,
    name: row.name,
    roleTitle: row.role_title,
    avatarColor: row.avatar_color,
    permission: row.permission,
    createdAt: row.created_at,
  };
}

/**
 * Ensures tables and initial demo accounts/documents exist. Idempotent and safe
 * to invoke in both local Wrangler dev and production D1.
 */
export async function ensureDatabase(db: D1Database): Promise<void> {
  // Fast path: if users table already exists and has data, skip DDL + seeding.
  try {
    const existing = await db.prepare("SELECT id FROM users LIMIT 1").first<{ id: string }>();
    if (existing?.id) return;
  } catch {
    // Table does not exist yet — run DDL below.
  }

  await db.batch(SCHEMA_STATEMENTS.map((sql) => db.prepare(sql)));

  const existingAfterDdl = await db.prepare("SELECT id FROM users LIMIT 1").first<{ id: string }>();
  if (existingAfterDdl?.id) return;

  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 1000 * 60 * 45).toISOString();
  const yesterday = new Date(Date.now() - 1000 * 60 * 60 * 20).toISOString();

  const seedDocs = [
    {
      id: "doc_seed_roadmap",
      ownerId: "usr_felix",
      title: "Q1 Product Brief — Ajaia Internal Docs",
      html: `<h1>Q1 Product Brief — Ajaia Internal Docs</h1><p>This workspace demonstrates a focused, production-ready collaborative document editor designed for fast-moving internal teams.</p><h2>Core Goals</h2><ul><li><p><strong>Zero-friction writing:</strong> Rich text formatting (<em>bold</em>, <em>italic</em>, <u>underline</u>, headings, lists) with debounced autosave and explicit version snapshots.</p></li><li><p><strong>Real file ingestion:</strong> Upload <code>.md</code>, <code>.txt</code>, or <code>.docx</code> files directly into editable documents.</p></li><li><p><strong>Clear ownership &amp; sharing:</strong> Explicit separation between <strong>My Documents</strong> and <strong>Shared with Me</strong>, backed by server-enforced <em>Owner</em>, <em>Editor</em>, and <em>Viewer</em> roles.</p></li></ul><h2>Try the Reviewer Walkthrough</h2><ol><li><p>Edit this paragraph and refresh the page to confirm D1 SQLite persistence.</p></li><li><p>Click <strong>Share</strong> to manage Maya (Editor) and Alex (Viewer) permissions.</p></li><li><p>Use the top-right account switcher to switch to <strong>Alex Rivera</strong> and verify read-only enforcement.</p></li></ol><blockquote><p>Prioritize depth in core workflows over shallow feature sprawl.</p></blockquote>`,
      sourceFilename: null,
      sourceMime: null,
      createdAt: yesterday,
      updatedAt: now,
    },
    {
      id: "doc_seed_notes",
      ownerId: "usr_felix",
      title: "Engineering Tradeoffs & Architecture Scratchpad",
      html: `<h1>Engineering Tradeoffs &amp; Architecture Scratchpad</h1><p>Private working notes owned solely by Felix. Use the <strong>Upload File</strong> button in the sidebar to import a <code>.md</code>, <code>.txt</code>, or <code>.docx</code> file, or click <strong>Export</strong> to download clean Markdown.</p><h2>Key Decisions</h2><ul><li><p><strong>SQLite via Cloudflare D1:</strong> Identical SQL engine locally and in production with zero external DB setup for reviewers.</p></li><li><p><strong>Pure-JS .docx parser:</strong> Built with <code>fflate</code> so Word imports run safely inside Cloudflare Workers with strict zip-bomb limits.</p></li></ul>`,
      sourceFilename: "architecture-notes.md",
      sourceMime: "text/markdown",
      createdAt: yesterday,
      updatedAt: earlier,
    },
    {
      id: "doc_seed_discovery",
      ownerId: "usr_maya",
      title: "Customer Discovery Synthesis — Team Workflows",
      html: `<h1>Customer Discovery Synthesis — Team Workflows</h1><p>Compiled from 12 internal team interviews on shared specs and launch runbooks. <strong>Shared with Felix (Editor) and Alex (Viewer).</strong></p><h2>Top Friction Points</h2><ol><li><p>Drafts scattered across local <code>.docx</code> and Markdown files without a quick way to bring them into a shared workspace.</p></li><li><p>Unclear document ownership and accidental edits when someone only needed read-only context.</p></li><li><p>No lightweight way to save a checkpoint before a big rewrite.</p></li></ol><p><em>Feel free to edit this document as Felix, or switch to Alex to experience view-only mode.</em></p>`,
      sourceFilename: null,
      sourceMime: null,
      createdAt: yesterday,
      updatedAt: earlier,
    },
  ];

  const stmts: D1PreparedStatement[] = [];

  for (const u of SEEDED_USERS) {
    stmts.push(
      db
        .prepare(
          "INSERT OR IGNORE INTO users (id, email, name, role_title, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        )
        .bind(u.id, u.email, u.name, u.roleTitle, u.avatarColor, yesterday),
    );
  }

  for (const d of seedDocs) {
    const clean = sanitizeHtml(d.html);
    const plain = htmlToPlainText(clean);
    const words = countWords(plain);
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO documents
           (id, owner_id, title, content_html, plain_text, word_count, source_filename, source_mime, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(d.id, d.ownerId, d.title, clean, plain, words, d.sourceFilename, d.sourceMime, d.createdAt, d.updatedAt),
    );
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO document_versions
           (id, document_id, author_id, title, content_html, word_count, summary, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `ver_seed_${d.id}`,
          d.id,
          d.ownerId,
          d.title,
          clean,
          words,
          d.sourceFilename ? `Imported from ${d.sourceFilename}` : "Initial seeded version",
          d.createdAt,
        ),
    );
  }

  // Seed realistic sharing relationships:
  // 1) Felix's roadmap shared with Maya (editor) & Alex (viewer)
  // 2) Maya's discovery doc shared with Felix (editor) & Alex (viewer)
  const seedShares = [
    ["shr_seed_1", "doc_seed_roadmap", "usr_maya", "editor", "usr_felix", earlier],
    ["shr_seed_2", "doc_seed_roadmap", "usr_alex", "viewer", "usr_felix", earlier],
    ["shr_seed_3", "doc_seed_discovery", "usr_felix", "editor", "usr_maya", earlier],
    ["shr_seed_4", "doc_seed_discovery", "usr_alex", "viewer", "usr_maya", earlier],
  ];
  for (const [id, docId, userId, perm, sharedBy, createdAt] of seedShares) {
    stmts.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO document_shares
           (id, document_id, user_id, permission, shared_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .bind(id, docId, userId, perm, sharedBy, createdAt),
    );
  }

  await db.batch(stmts);
}

export async function listUsers(db: D1Database): Promise<User[]> {
  const { results } = await db
    .prepare(
      `SELECT id, email, name, role_title, avatar_color, created_at
       FROM users
       ORDER BY CASE id WHEN 'usr_felix' THEN 0 WHEN 'usr_maya' THEN 1 WHEN 'usr_alex' THEN 2 ELSE 3 END,
                created_at ASC, name ASC`,
    )
    .all<UserRow>();
  return results.map(mapUser);
}

export async function getUserById(db: D1Database, id: string): Promise<User | null> {
  const row = await db
    .prepare("SELECT id, email, name, role_title, avatar_color, created_at FROM users WHERE id = ?")
    .bind(id)
    .first<UserRow>();
  return row ? mapUser(row) : null;
}

export async function getUserByEmail(db: D1Database, email: string): Promise<User | null> {
  const row = await db
    .prepare("SELECT id, email, name, role_title, avatar_color, created_at FROM users WHERE lower(email) = lower(?)")
    .bind(email.trim())
    .first<UserRow>();
  return row ? mapUser(row) : null;
}

const AVATAR_PALETTE = ["#3B5BDB", "#0CA678", "#E8590C", "#7048E8", "#D6336C", "#1098AD"];

export async function createOrGetUser(
  db: D1Database,
  email: string,
  name: string,
  roleTitle = "Team Member",
): Promise<User> {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await getUserByEmail(db, normalizedEmail);
  if (existing) return existing;

  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const color = AVATAR_PALETTE[Math.abs(normalizedEmail.charCodeAt(0) + normalizedEmail.length) % AVATAR_PALETTE.length];
  const now = new Date().toISOString();

  await db
    .prepare(
      "INSERT INTO users (id, email, name, role_title, avatar_color, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    )
    .bind(id, normalizedEmail, name.trim(), roleTitle.trim() || "Team Member", color, now)
    .run();

  return {
    id,
    email: normalizedEmail,
    name: name.trim(),
    roleTitle: roleTitle.trim() || "Team Member",
    avatarColor: color,
  };
}

export async function listDocumentsForUser(
  db: D1Database,
  userId: string,
  query = "",
): Promise<{ owned: DocumentSummary[]; shared: DocumentSummary[] }> {
  const trimmed = query.trim().toLowerCase();
  const like = `%${trimmed}%`;

  const ownedSql = trimmed
    ? `SELECT d.id, d.title, d.plain_text, d.word_count, d.source_filename, d.created_at, d.updated_at,
              u.id AS owner_id, u.email AS owner_email, u.name AS owner_name,
              u.role_title AS owner_role_title, u.avatar_color AS owner_avatar_color,
              'owner' AS access,
              (SELECT COUNT(*) FROM document_shares s WHERE s.document_id = d.id) AS share_count
       FROM documents d
       JOIN users u ON u.id = d.owner_id
       WHERE d.owner_id = ? AND (lower(d.title) LIKE ? OR lower(d.plain_text) LIKE ?)
       ORDER BY d.updated_at DESC`
    : `SELECT d.id, d.title, d.plain_text, d.word_count, d.source_filename, d.created_at, d.updated_at,
              u.id AS owner_id, u.email AS owner_email, u.name AS owner_name,
              u.role_title AS owner_role_title, u.avatar_color AS owner_avatar_color,
              'owner' AS access,
              (SELECT COUNT(*) FROM document_shares s WHERE s.document_id = d.id) AS share_count
       FROM documents d
       JOIN users u ON u.id = d.owner_id
       WHERE d.owner_id = ?
       ORDER BY d.updated_at DESC`;

  const sharedSql = trimmed
    ? `SELECT d.id, d.title, d.plain_text, d.word_count, d.source_filename, d.created_at, d.updated_at,
              u.id AS owner_id, u.email AS owner_email, u.name AS owner_name,
              u.role_title AS owner_role_title, u.avatar_color AS owner_avatar_color,
              s.permission AS access,
              (SELECT COUNT(*) FROM document_shares s2 WHERE s2.document_id = d.id) AS share_count
       FROM document_shares s
       JOIN documents d ON d.id = s.document_id
       JOIN users u ON u.id = d.owner_id
       WHERE s.user_id = ? AND d.owner_id != ? AND (lower(d.title) LIKE ? OR lower(d.plain_text) LIKE ?)
       ORDER BY d.updated_at DESC`
    : `SELECT d.id, d.title, d.plain_text, d.word_count, d.source_filename, d.created_at, d.updated_at,
              u.id AS owner_id, u.email AS owner_email, u.name AS owner_name,
              u.role_title AS owner_role_title, u.avatar_color AS owner_avatar_color,
              s.permission AS access,
              (SELECT COUNT(*) FROM document_shares s2 WHERE s2.document_id = d.id) AS share_count
       FROM document_shares s
       JOIN documents d ON d.id = s.document_id
       JOIN users u ON u.id = d.owner_id
       WHERE s.user_id = ? AND d.owner_id != ?
       ORDER BY d.updated_at DESC`;

  const ownedStmt = trimmed
    ? db.prepare(ownedSql).bind(userId, like, like)
    : db.prepare(ownedSql).bind(userId);
  const sharedStmt = trimmed
    ? db.prepare(sharedSql).bind(userId, userId, like, like)
    : db.prepare(sharedSql).bind(userId, userId);

  const [ownedRes, sharedRes] = await Promise.all([
    ownedStmt.all<DocumentSummaryRow>(),
    sharedStmt.all<DocumentSummaryRow>(),
  ]);

  return {
    owned: ownedRes.results.map(mapSummary),
    shared: sharedRes.results.map(mapSummary),
  };
}

export async function getDocumentAccess(
  db: D1Database,
  documentId: string,
  userId: string,
): Promise<{ exists: boolean; access: AccessLevel | null; ownerId: string | null }> {
  const doc = await db
    .prepare("SELECT id, owner_id FROM documents WHERE id = ?")
    .bind(documentId)
    .first<{ id: string; owner_id: string }>();

  if (!doc) {
    return { exists: false, access: null, ownerId: null };
  }
  if (doc.owner_id === userId) {
    return { exists: true, access: "owner", ownerId: doc.owner_id };
  }
  const share = await db
    .prepare("SELECT permission FROM document_shares WHERE document_id = ? AND user_id = ?")
    .bind(documentId, userId)
    .first<{ permission: SharePermission }>();

  return {
    exists: true,
    access: share?.permission ?? null,
    ownerId: doc.owner_id,
  };
}

export async function getDocumentDetail(
  db: D1Database,
  documentId: string,
  access: AccessLevel,
): Promise<DocumentDetail | null> {
  const row = await db
    .prepare(
      `SELECT d.id, d.title, d.content_html, d.plain_text, d.word_count, d.source_filename,
              d.created_at, d.updated_at,
              u.id AS owner_id, u.email AS owner_email, u.name AS owner_name,
              u.role_title AS owner_role_title, u.avatar_color AS owner_avatar_color,
              ? AS access,
              (SELECT COUNT(*) FROM document_shares s WHERE s.document_id = d.id) AS share_count
       FROM documents d
       JOIN users u ON u.id = d.owner_id
       WHERE d.id = ?`,
    )
    .bind(access, documentId)
    .first<DocumentDetailRow>();

  if (!row) return null;

  const sharesRes = await db
    .prepare(
      `SELECT s.id, s.document_id, s.user_id, s.permission, s.created_at,
              u.email, u.name, u.role_title, u.avatar_color
       FROM document_shares s
       JOIN users u ON u.id = s.user_id
       WHERE s.document_id = ?
       ORDER BY s.created_at ASC`,
    )
    .bind(documentId)
    .all<ShareRow>();

  return {
    ...mapSummary(row),
    contentHtml: row.content_html,
    shares: sharesRes.results.map(mapShare),
  };
}

export async function createDocument(
  db: D1Database,
  input: {
    ownerId: string;
    title: string;
    contentHtml: string;
    sourceFilename?: string | null;
    sourceMime?: string | null;
    versionSummary?: string;
  },
): Promise<DocumentDetail> {
  const id = `doc_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  const title = input.title.trim() || "Untitled Document";
  const cleanHtml = sanitizeHtml(input.contentHtml);
  const plainText = htmlToPlainText(cleanHtml);
  const wordCount = countWords(plainText);

  await db.batch([
    db
      .prepare(
        `INSERT INTO documents
         (id, owner_id, title, content_html, plain_text, word_count, source_filename, source_mime, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        input.ownerId,
        title,
        cleanHtml,
        plainText,
        wordCount,
        input.sourceFilename ?? null,
        input.sourceMime ?? null,
        now,
        now,
      ),
    db
      .prepare(
        `INSERT INTO document_versions
         (id, document_id, author_id, title, content_html, word_count, summary, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        `ver_${crypto.randomUUID().slice(0, 12)}`,
        id,
        input.ownerId,
        title,
        cleanHtml,
        wordCount,
        input.versionSummary ?? "Initial document",
        now,
      ),
  ]);

  const created = await getDocumentDetail(db, id, "owner");
  if (!created) throw new Error("Failed to reload newly created document");
  return created;
}

export async function updateDocument(
  db: D1Database,
  input: {
    documentId: string;
    actorId: string;
    access: AccessLevel;
    title?: string;
    contentHtml?: string;
    createSnapshot?: boolean;
    snapshotSummary?: string;
  },
): Promise<DocumentDetail | null> {
  const current = await db
    .prepare("SELECT id, title, content_html FROM documents WHERE id = ?")
    .bind(input.documentId)
    .first<{ id: string; title: string; content_html: string }>();

  if (!current) return null;

  const nextTitle = input.title !== undefined ? input.title.trim() || "Untitled Document" : current.title;
  const nextHtml = input.contentHtml !== undefined ? sanitizeHtml(input.contentHtml) : current.content_html;
  const plainText = htmlToPlainText(nextHtml);
  const wordCount = countWords(plainText);
  const now = new Date().toISOString();

  const stmts: D1PreparedStatement[] = [
    db
      .prepare(
        `UPDATE documents
         SET title = ?, content_html = ?, plain_text = ?, word_count = ?, updated_at = ?
         WHERE id = ?`,
      )
      .bind(nextTitle, nextHtml, plainText, wordCount, now, input.documentId),
  ];

  if (input.createSnapshot) {
    stmts.push(
      db
        .prepare(
          `INSERT INTO document_versions
           (id, document_id, author_id, title, content_html, word_count, summary, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          `ver_${crypto.randomUUID().slice(0, 12)}`,
          input.documentId,
          input.actorId,
          nextTitle,
          nextHtml,
          wordCount,
          input.snapshotSummary?.trim() || "Saved version",
          now,
        ),
    );
  }

  await db.batch(stmts);
  return getDocumentDetail(db, input.documentId, input.access);
}

export async function deleteDocument(db: D1Database, documentId: string): Promise<void> {
  await db.batch([
    db.prepare("DELETE FROM document_versions WHERE document_id = ?").bind(documentId),
    db.prepare("DELETE FROM document_shares WHERE document_id = ?").bind(documentId),
    db.prepare("DELETE FROM documents WHERE id = ?").bind(documentId),
  ]);
}

export async function upsertShare(
  db: D1Database,
  input: {
    documentId: string;
    targetUserId: string;
    sharedByUserId: string;
    permission: SharePermission;
  },
): Promise<DocumentShare[]> {
  const now = new Date().toISOString();
  const id = `shr_${crypto.randomUUID().slice(0, 12)}`;

  await db
    .prepare(
      `INSERT INTO document_shares (id, document_id, user_id, permission, shared_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(document_id, user_id)
       DO UPDATE SET permission = excluded.permission, shared_by = excluded.shared_by`,
    )
    .bind(id, input.documentId, input.targetUserId, input.permission, input.sharedByUserId, now)
    .run();

  const sharesRes = await db
    .prepare(
      `SELECT s.id, s.document_id, s.user_id, s.permission, s.created_at,
              u.email, u.name, u.role_title, u.avatar_color
       FROM document_shares s
       JOIN users u ON u.id = s.user_id
       WHERE s.document_id = ?
       ORDER BY s.created_at ASC`,
    )
    .bind(input.documentId)
    .all<ShareRow>();

  return sharesRes.results.map(mapShare);
}

export async function removeShare(
  db: D1Database,
  documentId: string,
  targetUserId: string,
): Promise<boolean> {
  const res = await db
    .prepare("DELETE FROM document_shares WHERE document_id = ? AND user_id = ?")
    .bind(documentId, targetUserId)
    .run();
  return (res.meta?.changes ?? 0) > 0;
}

export async function listVersions(db: D1Database, documentId: string): Promise<DocumentVersion[]> {
  const { results } = await db
    .prepare(
      `SELECT v.id, v.document_id, v.title, v.content_html, v.word_count, v.summary, v.created_at,
              u.id AS author_id, u.name AS author_name, u.email AS author_email, u.avatar_color AS author_avatar_color
       FROM document_versions v
       JOIN users u ON u.id = v.author_id
       WHERE v.document_id = ?
       ORDER BY v.created_at DESC
       LIMIT 30`,
    )
    .bind(documentId)
    .all<VersionRow>();

  return results.map((row) => ({
    id: row.id,
    documentId: row.document_id,
    title: row.title,
    contentHtml: row.content_html,
    wordCount: Number(row.word_count) || 0,
    summary: row.summary,
    author: {
      id: row.author_id,
      name: row.author_name,
      email: row.author_email,
      avatarColor: row.author_avatar_color,
    },
    createdAt: row.created_at,
  }));
}

export async function restoreVersion(
  db: D1Database,
  input: {
    documentId: string;
    versionId: string;
    actorId: string;
    access: AccessLevel;
  },
): Promise<DocumentDetail | null> {
  const target = await db
    .prepare("SELECT id, title, content_html, created_at FROM document_versions WHERE id = ? AND document_id = ?")
    .bind(input.versionId, input.documentId)
    .first<{ id: string; title: string; content_html: string; created_at: string }>();

  if (!target) return null;

  return updateDocument(db, {
    documentId: input.documentId,
    actorId: input.actorId,
    access: input.access,
    title: target.title,
    contentHtml: target.content_html,
    createSnapshot: true,
    snapshotSummary: `Restored version from ${new Date(target.created_at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}`,
  });
}
