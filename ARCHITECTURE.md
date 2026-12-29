# Architecture & Prioritization Note — Ajaia Docs

## 1. Product Goal & Prioritization

With a strict 4–6 hour timebox, I prioritized **depth and reliability across the core document lifecycle** over superficial Google Docs feature parity:

1. **Coherent rich-text editing** that feels calm, legible, and dependable across refreshes (ProseMirror via Tiptap, debounced autosave + explicit version checkpoints).
2. **Real, product-relevant file ingestion** (`.md`, `.txt`, `.docx`) that turns existing local files into editable rich-text documents—either as a new document or appended into an existing draft.
3. **Server-enforced sharing with clear visual ownership** (`My Documents` vs `Shared with Me`, Owner / Editor / Viewer roles, and a frictionless demo account switcher so reviewers can verify permissions immediately).
4. **Zero-friction local & live persistence** using the same SQLite engine locally and in production.

Two lightweight stretch additions—**Version History (snapshots + restore)** and **Markdown/HTML/PDF Export**—were included because they naturally reuse the same sanitized HTML representation and D1 persistence layer with minimal added complexity.

---

## 2. System Architecture

```text
Browser (React 19 + Tiptap + Tailwind v4)
   │  HTTPS (same-origin signed HttpOnly cookie: ajaia_session)
   ▼
Cloudflare Worker (Hono API + Workers Static Assets)
   ├── /api/session/*           HMAC-SHA256 cookie auth (Web Crypto timingSafeEqual)
   ├── /api/docs/*              CRUD, search, server-side HTML sanitization
   ├── /api/docs/import         Multipart upload (.md, .txt, .docx via fflate)
   ├── /api/docs/:id/shares/*   Owner-gated Viewer/Editor access control
   ├── /api/docs/:id/versions/* Snapshot history & restore
   └── /api/docs/:id/export     Markdown (.md) and standalone HTML export
   │
   ▼
Cloudflare D1 (SQLite)
   ├── users                    Seeded & custom workspace accounts
   ├── documents                Owner, title, sanitized HTML, plain_text, word_count
   ├── document_shares          UNIQUE(document_id, user_id), CHECK(permission)
   └── document_versions        Immutable snapshots with author & summary
```

### Key Technical Decisions & Tradeoffs

- **Cloudflare Workers + D1 (SQLite) + Cloudflare Vite Plugin:**
  - *Why:* Reviewers get identical SQLite behavior locally (`npm run dev` via Miniflare) and in production (`*.workers.dev`), with zero external database provisioning, zero cold-start sleep, and no paid dependencies.
  - *Tradeoff:* D1 is single-primary SQLite rather than a multi-region CRDT state store—ideal for async team editing and clean relational authorization, while deferring sub-100ms multi-cursor co-editing.
- **Tiptap (ProseMirror) over raw `contentEditable`:**
  - *Why:* Raw `contentEditable` produces inconsistent DOM across browsers (`<div>` vs `<p>`, broken list nesting, unreliable undo stacks). Tiptap provides deterministic rich-text serialization, clean Markdown shortcuts, and reliable `editable` toggling for Viewers.
- **Pure-JS `.docx` OOXML importer (`fflate`) over `mammoth`:**
  - *Why:* `mammoth` depends on older Node-oriented libraries and inflates Worker bundle size. Writing a focused ~120-line OOXML parser on top of `fflate` (8 KB) keeps the Worker bundle compact (`~63 KB` gzipped), runs natively in V8 isolates, and enforces a strict 20 MB decompressed size ceiling to prevent zip bombs.
  - *Tradeoff:* Supports the core formatting subset (headings, bold, italic, underline, strikethrough, quotes, bulleted & numbered lists) rather than complex Word tables, footnotes, or embedded images.
- **Server-side HTML Allowlist Sanitization (`worker/lib/sanitize.ts`):**
  - *Why:* Never trust client-submitted HTML or uploaded `.md`/`.docx` content. Every write and import passes through a zero-DOM allowlist sanitizer that strips `<script>`, `<iframe>`, event handlers (`on*`), and `javascript:` URLs before persistence.
- **Signed Cookie Auth with Demo Account Switcher (`worker/lib/auth.ts`):**
  - *Why:* Keeps reviewer friction near zero (no email verification or OAuth setup) while still exercising real HTTP-only HMAC-SHA256 cookies, constant-time signature verification, and strict server-side `401`/`403` enforcement on every endpoint.
- **Real SQLite Integration Tests (`node:sqlite`):**
  - *Why:* Instead of mocking database calls, `tests/helpers/sqlite-d1.ts` wraps Node's built-in `node:sqlite` (`DatabaseSync(":memory:")` with `PRAGMA foreign_keys = ON`) behind the D1 interface so every Vitest run verifies real SQL, foreign keys, `UNIQUE` constraints, and `CHECK` constraints in ~1 second.

---

## 3. Intentional Scope Cuts

To ship a polished, bug-free vertical slice within the timebox, I deliberately deferred:

- **Real-time multi-cursor editing (Yjs / WebSockets):** Autosave + snapshots cover async document collaboration cleanly without CRDT state synchronization complexity.
- **Inline comments & suggestion mode:** Kept the editor surface uncluttered and focused on core editing and sharing correctness.
- **Binary attachments (PDFs, images) stored in object storage (R2):** Focused file upload on turning `.md`, `.txt`, and `.docx` files directly into editable rich-text content.
- **Full OAuth / password auth:** Replaced with seeded demo accounts + signed HTTP-only cookies to maximize testability for reviewers.

## 4. What I Would Build Next (With Another 2–4 Hours)

1. **Real-time collaborative editing & presence cursors** using **Cloudflare Durable Objects + Yjs** WebSockets so Felix and Maya can edit the same paragraph simultaneously and see live cursors.
2. **Inline comment threads** anchored to ProseMirror marks with resolve/reply states.
3. **Cloudflare R2 attachment storage** for attaching PDFs/images alongside a document with signed download URLs.
4. **SQLite FTS5 full-text search** + **Playwright CI E2E suite** running automatically on every pull request.
