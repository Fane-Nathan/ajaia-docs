import { Hono } from "hono";
import { z } from "zod";
import { MAX_IMPORT_BYTES, SUPPORTED_IMPORT_EXTENSIONS, type User } from "../shared/types";
import {
  SESSION_COOKIE_NAME,
  buildSessionCookie,
  clearSessionCookie,
  readCookie,
  resolveSessionSecret,
  signSessionToken,
  verifySessionToken,
} from "./lib/auth";
import {
  createDocument,
  createOrGetUser,
  deleteDocument,
  ensureDatabase,
  getDocumentAccess,
  getDocumentDetail,
  getUserByEmail,
  getUserById,
  listDocumentsForUser,
  listUsers,
  listVersions,
  removeShare,
  restoreVersion,
  updateDocument,
  upsertShare,
} from "./lib/db";
import { UserFacingError } from "./lib/errors";
import { parseUploadedFile } from "./lib/importers";
import { htmlToMarkdown } from "./lib/markdown";
import { escapeHtml, sanitizeHtml } from "./lib/sanitize";

export interface AppBindings {
  DB: D1Database;
  SESSION_SECRET?: string;
}

interface AppVariables {
  user: User | null;
}

const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  name: z.string().trim().min(2, "Name must be at least 2 characters.").max(80).optional(),
  roleTitle: z.string().trim().max(60).optional(),
});

const createDocSchema = z.object({
  title: z.string().trim().min(1, "Document title cannot be empty.").max(140).optional(),
  contentHtml: z.string().optional(),
});

const updateDocSchema = z.object({
  title: z.string().trim().min(1, "Document title cannot be empty.").max(140).optional(),
  contentHtml: z.string().optional(),
  basedOn: z.string().max(64).optional(),
  onConflict: z.enum(["keep-mine", "keep-theirs"]).optional(),
  createSnapshot: z.boolean().optional(),
  snapshotSummary: z.string().trim().max(120).optional(),
});

const shareSchema = z.object({
  email: z.string().trim().email("Enter a valid teammate email address."),
  permission: z.enum(["viewer", "editor"]),
});

function isHttpsRequest(req: Request): boolean {
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim() === "https";
  return new URL(req.url).protocol === "https:";
}

function safeDownloadSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "document"
  );
}

export function createApp() {
  const app = new Hono<{ Bindings: AppBindings; Variables: AppVariables }>();

  // Structured error logging & safe JSON responses
  app.onError((err, c) => {
    if (err instanceof UserFacingError) {
      return c.json({ error: err.message }, err.status);
    }
    console.error(
      JSON.stringify({
        level: "error",
        event: "unhandled_api_error",
        path: c.req.path,
        method: c.req.method,
        message: err instanceof Error ? err.message : String(err),
      }),
    );
    return c.json({ error: "An unexpected server error occurred. Please try again." }, 500);
  });

  // Bootstrap DB & resolve current signed session cookie on every /api/* request
  app.use("/api/*", async (c, next) => {
    await ensureDatabase(c.env.DB);
    const cookieToken = readCookie(c.req.header("cookie"), SESSION_COOKIE_NAME);
    const secret = resolveSessionSecret(c.env.SESSION_SECRET);
    let user: User | null = null;

    if (cookieToken) {
      const uid = await verifySessionToken(cookieToken, secret);
      if (uid) {
        user = await getUserById(c.env.DB, uid);
      }
    }

    c.set("user", user);
    await next();
  });

  // Health & capabilities
  app.get("/api/health", (c) =>
    c.json({
      ok: true,
      supportedImportExtensions: SUPPORTED_IMPORT_EXTENSIONS,
      maxImportBytes: MAX_IMPORT_BYTES,
    }),
  );

  // ---------------- Auth / Session ----------------

  app.get("/api/session", async (c) => {
    const users = await listUsers(c.env.DB);
    return c.json({
      user: c.get("user"),
      users,
    });
  });

  app.post("/api/session/login", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid login payload." }, 400);
    }

    const { email, name, roleTitle } = parsed.data;
    let user = await getUserByEmail(c.env.DB, email);

    if (!user) {
      if (!name) {
        return c.json(
          { error: `No account found for ${email}. Provide a display name to create a workspace user.` },
          404,
        );
      }
      user = await createOrGetUser(c.env.DB, email, name, roleTitle);
    }

    const secret = resolveSessionSecret(c.env.SESSION_SECRET);
    const token = await signSessionToken(user.id, secret);
    c.header("Set-Cookie", buildSessionCookie(token, isHttpsRequest(c.req.raw)));

    const users = await listUsers(c.env.DB);
    return c.json({ user, users });
  });

  app.post("/api/session/logout", (c) => {
    c.header("Set-Cookie", clearSessionCookie(isHttpsRequest(c.req.raw)));
    return c.json({ ok: true });
  });

  // ---------------- Documents ----------------

  app.get("/api/docs", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const q = c.req.query("q") ?? "";
    const result = await listDocumentsForUser(c.env.DB, user.id, q);
    return c.json(result);
  });

  app.post("/api/docs", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const body = await c.req.json().catch(() => ({}));
    const parsed = createDocSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid document payload." }, 400);
    }

    const doc = await createDocument(c.env.DB, {
      ownerId: user.id,
      title: parsed.data.title ?? "Untitled Document",
      contentHtml: parsed.data.contentHtml ?? "<p></p>",
      versionSummary: "Created document",
    });

    return c.json(doc, 201);
  });

  app.post("/api/docs/import", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    // Guard against oversized payloads before buffering multipart body
    const contentLength = Number(c.req.header("content-length") ?? "0");
    if (Number.isFinite(contentLength) && contentLength > MAX_IMPORT_BYTES + 256 * 1024) {
      return c.json({ error: "Upload exceeds the 5 MB limit." }, 413);
    }

    let formData: FormData;
    try {
      formData = await c.req.formData();
    } catch {
      return c.json({ error: "Expected multipart/form-data upload with a 'file' field." }, 400);
    }

    const fileEntry = formData.get("file");
    if (!(fileEntry instanceof File)) {
      return c.json({ error: "Missing 'file' in upload request." }, 400);
    }

    const mode = String(formData.get("mode") ?? "new").trim();
    const targetDocId = String(formData.get("documentId") ?? "").trim();

    const imported = await parseUploadedFile(fileEntry);

    if (mode === "append" && targetDocId) {
      const check = await getDocumentAccess(c.env.DB, targetDocId, user.id);
      if (!check.exists) return c.json({ error: "Target document not found." }, 404);
      if (check.access !== "owner" && check.access !== "editor") {
        return c.json({ error: "You do not have permission to edit this document." }, 403);
      }

      const existing = await getDocumentDetail(c.env.DB, targetDocId, check.access);
      if (!existing) return c.json({ error: "Target document not found." }, 404);

      const separator = existing.wordCount > 0 ? "<hr>" : "";
      const mergedHtml = `${existing.contentHtml}${separator}${imported.contentHtml}`;

      const updated = await updateDocument(c.env.DB, {
        documentId: targetDocId,
        actorId: user.id,
        access: check.access,
        contentHtml: mergedHtml,
        basedOn: existing.revision,
        createSnapshot: true,
        snapshotSummary: `Imported ${imported.filename}`,
      });

      return c.json({ document: updated, importedFilename: imported.filename, mode: "append" });
    }

    const created = await createDocument(c.env.DB, {
      ownerId: user.id,
      title: imported.title,
      contentHtml: imported.contentHtml,
      sourceFilename: imported.filename,
      sourceMime: imported.mimeType,
      versionSummary: `Imported from ${imported.filename}`,
    });

    return c.json({ document: created, importedFilename: imported.filename, mode: "new" }, 201);
  });

  app.get("/api/docs/:id", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const id = c.req.param("id");
    const check = await getDocumentAccess(c.env.DB, id, user.id);
    if (!check.exists) return c.json({ error: "Document not found." }, 404);
    if (!check.access) return c.json({ error: "You do not have access to this document." }, 403);

    const doc = await getDocumentDetail(c.env.DB, id, check.access);
    return c.json(doc);
  });

  app.patch("/api/docs/:id", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const id = c.req.param("id");
    const check = await getDocumentAccess(c.env.DB, id, user.id);
    if (!check.exists) return c.json({ error: "Document not found." }, 404);
    if (check.access !== "owner" && check.access !== "editor") {
      return c.json({ error: "View-only access: you cannot edit this document." }, 403);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = updateDocSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid update payload." }, 400);
    }

    const updated = await updateDocument(c.env.DB, {
      documentId: id,
      actorId: user.id,
      access: check.access,
      title: parsed.data.title,
      contentHtml: parsed.data.contentHtml,
      basedOn: parsed.data.basedOn,
      onConflict: parsed.data.onConflict,
      createSnapshot: parsed.data.createSnapshot,
      snapshotSummary: parsed.data.snapshotSummary,
    });

    if (!updated) return c.json({ error: "Document not found." }, 404);
    return c.json(updated);
  });

  app.delete("/api/docs/:id", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const id = c.req.param("id");
    const check = await getDocumentAccess(c.env.DB, id, user.id);
    if (!check.exists) return c.json({ error: "Document not found." }, 404);
    if (check.access !== "owner") {
      return c.json({ error: "Only the document owner can delete this document." }, 403);
    }

    await deleteDocument(c.env.DB, id);
    return c.json({ ok: true });
  });

  // ---------------- Sharing ----------------

  app.post("/api/docs/:id/shares", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const id = c.req.param("id");
    const check = await getDocumentAccess(c.env.DB, id, user.id);
    if (!check.exists) return c.json({ error: "Document not found." }, 404);
    if (check.access !== "owner") {
      return c.json({ error: "Only the document owner can manage sharing." }, 403);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = shareSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: parsed.error.issues[0]?.message ?? "Invalid share payload." }, 400);
    }

    const target = await getUserByEmail(c.env.DB, parsed.data.email);
    if (!target) {
      return c.json(
        {
          error: `No workspace user found for "${parsed.data.email}". Try one of the seeded team accounts (felix@ajaia.dev, maya@ajaia.dev, alex@ajaia.dev).`,
        },
        404,
      );
    }
    if (target.id === user.id) {
      return c.json({ error: "You already own this document." }, 400);
    }

    const shares = await upsertShare(c.env.DB, {
      documentId: id,
      targetUserId: target.id,
      sharedByUserId: user.id,
      permission: parsed.data.permission,
    });

    return c.json({ shares });
  });

  app.delete("/api/docs/:id/shares/:userId", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const id = c.req.param("id");
    const targetUserId = c.req.param("userId");
    const check = await getDocumentAccess(c.env.DB, id, user.id);
    if (!check.exists) return c.json({ error: "Document not found." }, 404);

    // Owner can revoke anyone; a collaborator can remove themselves from Shared with Me.
    if (check.access !== "owner" && user.id !== targetUserId) {
      return c.json({ error: "Only the document owner can revoke another collaborator's access." }, 403);
    }

    await removeShare(c.env.DB, id, targetUserId);
    const updated = check.access === "owner" ? await getDocumentDetail(c.env.DB, id, "owner") : null;
    return c.json({ ok: true, shares: updated?.shares ?? [] });
  });

  // ---------------- Version History & Export ----------------

  app.get("/api/docs/:id/versions", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const id = c.req.param("id");
    const check = await getDocumentAccess(c.env.DB, id, user.id);
    if (!check.exists) return c.json({ error: "Document not found." }, 404);
    if (!check.access) return c.json({ error: "You do not have access to this document." }, 403);

    const versions = await listVersions(c.env.DB, id);
    return c.json({ versions });
  });

  app.post("/api/docs/:id/versions/:versionId/restore", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const id = c.req.param("id");
    const versionId = c.req.param("versionId");
    const check = await getDocumentAccess(c.env.DB, id, user.id);
    if (!check.exists) return c.json({ error: "Document not found." }, 404);
    if (check.access !== "owner" && check.access !== "editor") {
      return c.json({ error: "View-only access: you cannot restore versions." }, 403);
    }

    const restored = await restoreVersion(c.env.DB, {
      documentId: id,
      versionId,
      actorId: user.id,
      access: check.access,
    });

    if (!restored) return c.json({ error: "Version snapshot not found." }, 404);
    return c.json(restored);
  });

  app.get("/api/docs/:id/export", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ error: "Sign in required." }, 401);

    const id = c.req.param("id");
    const format = (c.req.query("format") ?? "md").toLowerCase();
    const check = await getDocumentAccess(c.env.DB, id, user.id);
    if (!check.exists) return c.json({ error: "Document not found." }, 404);
    if (!check.access) return c.json({ error: "You do not have access to this document." }, 403);

    const doc = await getDocumentDetail(c.env.DB, id, check.access);
    if (!doc) return c.json({ error: "Document not found." }, 404);

    const slug = safeDownloadSlug(doc.title);

    if (format === "html") {
      const standalone = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(doc.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; max-width: 760px; margin: 48px auto; padding: 0 24px; line-height: 1.65; color: #1e293b; }
    h1, h2, h3 { color: #0f172a; line-height: 1.25; }
    blockquote { border-left: 3px solid #cbd5e1; margin: 16px 0; padding-left: 16px; color: #475569; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-size: 0.9em; }
    pre { background: #0f172a; color: #f8fafc; padding: 16px; border-radius: 8px; overflow-x: auto; }
    pre code { background: transparent; padding: 0; }
  </style>
</head>
<body>
${sanitizeHtml(doc.contentHtml)}
</body>
</html>`;
      return new Response(standalone, {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="${slug}.html"`,
        },
      });
    }

    const markdown = htmlToMarkdown(doc.contentHtml, doc.title);
    return new Response(markdown, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="${slug}.md"`,
      },
    });
  });

  app.all("/api/*", (c) => c.json({ error: "API route not found." }, 404));

  return app;
}
