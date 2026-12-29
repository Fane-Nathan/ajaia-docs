# Ajaia Docs — Lightweight Collaborative Document Editor

A focused, full-stack collaborative document workspace inspired by Google Docs, built for the **Ajaia LLC AI-Native Full Stack Developer Assignment**.

- **Live Deployment:** https://ajaia-docs.felnat-surjo.workers.dev
- **Stack:** React 19 + TypeScript + Tailwind CSS v4 + Tiptap (ProseMirror) + Hono + Cloudflare Workers & D1 (SQLite)

---

## Key Capabilities

1. **Document Creation & Rich-Text Editing**
   - Create, inline-rename, delete, and full-text search documents.
   - Tiptap / ProseMirror editor supporting **Bold**, *Italic*, <u>Underline</u>, Strikethrough, Inline Code, Headings (`H1`–`H3`), Bulleted & Numbered Lists, Blockquotes, Dividers, Undo/Redo, and Markdown shortcuts (`# `, `- `, `> `).
   - Debounced autosave (`850 ms`) with live status (`Saved`, `Saving...`, `Unsaved...`), word count, and explicit version checkpoints (`Save version` / `Ctrl+S`).

2. **File Upload (`.md`, `.txt`, `.docx` — max 5 MB)**
   - Drag-and-drop or browse to import `.md`, `.txt`, or `.docx` files either as a **new editable document** or **appended into the current document**.
   - Preserves headings, bold, italic, underline, and bulleted/numbered lists; sanitizes all HTML server-side and rejects unsupported types or empty/oversized files with clear messages.

3. **Sharing & Role-Based Access Control**
   - Distinct **My Documents** (owned) and **Shared with Me** (collaborator) sidebar sections with owner avatars and `Editor` / `Viewer` badges.
   - Server-enforced permissions on every API route:
     - **Owner:** Full control (edit, rename, share, change roles, revoke, delete, restore versions).
     - **Editor:** Read, edit, insert uploaded files, and restore versions (cannot delete or manage shares).
     - **Viewer:** Read-only UI banner + locked editor; write requests rejected with `403 Forbidden`.
   - 1-click **Demo Account Switcher** (top-right) and **Test as** button inside the Share dialog so reviewers can test multi-user sharing flows in seconds.

4. **Persistence, Version History & Export**
   - All users, documents, shares, and version snapshots persist in **Cloudflare D1 (SQLite)** across page refreshes and sessions.
   - Built-in **Version History** drawer with sanitized preview and 1-click restore.
   - Export any document to **Markdown (`.md`)**, **standalone HTML (`.html`)**, or **Print / Save as PDF**.

---

## Seeded Demo Accounts (No Password Required)

On first visit, the app opens signed in as **Felix Surjodinoto**. Use the top-right account menu (or **Sign out**) to switch accounts or create a new workspace user:

| Name | Email | Role Title | Pre-seeded Access |
| --- | --- | --- | --- |
| **Felix Surjodinoto** | `felix@ajaia.dev` | Product Engineering | Owns 2 docs; Editor on Maya's doc |
| **Maya Lin** | `maya@ajaia.dev` | Product Lead | Owns 1 doc; Editor on Felix's roadmap |
| **Alex Rivera** | `alex@ajaia.dev` | Operations | Viewer (read-only) on both shared docs |

---

## Supported File Upload Types

| Extension | Behavior | Size Limit |
| --- | --- | --- |
| `.md` | Parsed as GitHub-flavored Markdown into rich HTML (sanitized server-side) | 5 MB |
| `.txt` | Converted into clean paragraphs preserving line breaks | 5 MB |
| `.docx` | Extracted via pure-JS OOXML parser (`fflate`) preserving headings, bold, italic, underline, and lists | 5 MB (20 MB decompressed cap) |

Any other extension (e.g., `.pdf`, `.exe`, `.zip`) is rejected both client-side and server-side with `400 Bad Request`.

---

## Local Setup & Run Instructions

**Prerequisites:** Node.js `>= 22.13` (tested on Node 26) and npm. **No external database, paid service, or `.env` keys are required to run locally.**

```bash
# 1. Install dependencies
npm install

# 2. Start local dev server (Vite + Cloudflare Workers + local D1 SQLite)
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`). On the first API request, `worker/lib/db.ts` automatically creates the SQLite schema and seeds the 3 demo accounts and 3 sample documents.

### Running Tests, Typecheck & Production Build

```bash
# Run automated integration + unit tests (Vitest + real in-memory SQLite)
npm test

# Type-check frontend, shared types, and Cloudflare Worker
npm run typecheck

# Build production client SPA + Worker bundle
npm run build
```

### Deploying to Cloudflare Workers (Optional)

```bash
npx wrangler login
npx wrangler d1 migrations apply ajaia-docs-db --remote
npx wrangler secret put SESSION_SECRET
npm run deploy
```

---

## Project Structure

```text
ajaia-docs/
├── shared/
│   └── types.ts                # Shared TypeScript contracts (frontend + Worker)
├── worker/
│   ├── index.ts                # Cloudflare Worker fetch entrypoint
│   ├── app.ts                  # Hono REST API, Zod validation, auth & RBAC
│   └── lib/
│       ├── auth.ts             # HMAC-SHA256 signed HttpOnly cookie sessions
│       ├── db.ts               # D1 SQLite schema bootstrap, seed data, queries
│       ├── importers.ts        # .md, .txt, and pure-JS .docx OOXML importer
│       └── sanitize.ts         # Strict HTML allowlist sanitizer + Markdown exporter
├── src/
│   ├── App.tsx                 # Workspace state, autosave, account switcher, toasts
│   ├── index.css               # Tailwind v4 + editorial ProseMirror & print styles
│   ├── lib/api.ts              # Typed API client
│   └── components/
│       ├── Sidebar.tsx         # My Documents / Shared with Me navigation & search
│       ├── RichEditor.tsx      # Tiptap rich-text editor & formatting toolbar
│       ├── UploadModal.tsx     # Drag-and-drop .md/.txt/.docx import dialog
│       ├── ShareModal.tsx      # Collaborator management + 1-click "Test as"
│       ├── VersionsDrawer.tsx  # Snapshot history viewer & restore
│       ├── LoginScreen.tsx     # Seeded account picker + create workspace user
│       └── Avatar.tsx          # User initials badge
├── migrations/
│   └── 0001_init.sql           # Relational SQLite / D1 schema
├── tests/
│   ├── helpers/sqlite-d1.ts    # D1Database shim backed by Node built-in node:sqlite
│   ├── api.test.ts             # End-to-end API, RBAC, upload, snapshot & export tests
│   └── sanitize-and-import.test.ts
├── wrangler.jsonc              # Cloudflare Workers + Static Assets + D1 config
├── ARCHITECTURE.md             # Architecture & prioritization note
├── AI_WORKFLOW.md              # AI-native workflow note
└── SUBMISSION.md               # Submission checklist & reviewer guide
```
