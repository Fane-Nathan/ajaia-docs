# AI-Native Workflow Note

## 1. AI Tools Used

- **Google Antigravity** (agentic IDE powered by Gemini models) as my primary coding, architecture, and verification partner.
- **Cloudflare MCP & Wrangler** for live D1 provisioning, type generation (`wrangler types`), and Workers deployment.
- **Automated Browser QA Subagent** for end-to-end live verification against the deployed Cloudflare Workers URL (`https://ajaia-docs.felnat-surjo.workers.dev`).

---

## 2. Where AI Materially Sped Up Work

- **Full-stack scaffolding & type contracts:** Generated the Vite + React 19 + Tailwind v4 + Hono + Cloudflare Workers setup, shared TypeScript DTOs (`shared/types.ts`), and D1 schema/seed data in a single coordinated pass.
- **Focused Worker-native file importer:** Accelerated implementation of the `.md`, `.txt`, and pure-JS `.docx` OOXML parser (`worker/lib/importers.ts`) and strict server-side HTML allowlist sanitizer (`worker/lib/sanitize.ts`).
- **High-signal integration test harness:** Built a lightweight `D1Database` adapter over Node's built-in `node:sqlite` (`tests/helpers/sqlite-d1.ts`) plus 9 end-to-end tests covering authentication, tampered cookie rejection, Owner/Editor/Viewer RBAC, real ZIP `.docx` parsing, XSS sanitization, version restore, and Markdown export.
- **UI polish:** Quickly iterated on editorial document typography, toolbar controls, Share/Upload modals, and print-to-PDF CSS.

---

## 3. What AI-Generated Output I Changed or Rejected

AI output was treated as a draft and reviewed critically against runtime constraints, security rules, and live browser behavior:

1. **Rejected bundling `mammoth` for `.docx` parsing on Cloudflare Workers:**
   - Initial instinct was to pull in `mammoth` for Word conversion. Because Cloudflare Workers run in V8 isolates without a standard filesystem and benefit from lean bundles, I replaced that approach with a focused pure-JS OOXML parser on top of `fflate` (8 KB) with an explicit `20 MB` decompressed zip-bomb limit and `PK\x03\x04` magic-byte check.
2. **Hardened Web Crypto signature comparison & TypeScript types:**
   - Initial HMAC verification in `worker/lib/auth.ts` failed strict TypeScript `BufferSource` checks (`Uint8Array<ArrayBufferLike>` vs `Uint8Array<ArrayBuffer>`). I tightened `base64UrlToBytes` to allocate explicit `ArrayBuffer`-backed views and added constant-time verification (`crypto.subtle.timingSafeEqual` with a constant-time XOR fallback for Node test environments).
3. **Fixed 3 concrete UX/logic defects caught during live browser QA on the first deployment:**
   - *Wrong default demo account:* The initial `ORDER BY created_at ASC, name ASC` query sorted all 3 seeded accounts alphabetically because they shared the same seed timestamp, auto-signing first-time visitors into **Alex Rivera (Viewer)** instead of **Felix Surjodinoto (Owner)**. Fixed both the SQL ordering and client default selection.
   - *Collapsed sidebar on mid-width desktop screens:* Using Tailwind's `lg:block` (`1024px`) hid the `My Documents` / `Shared with Me` sidebar behind a hamburger menu on ~960–1020px desktop windows, obscuring the owned-vs-shared distinction on first glance. Changed the docked breakpoint to `md:block` (`768px`) and ensured mobile drawer actions auto-close the overlay.
   - *Spurious `PATCH` on document load:* Opening an editable document triggered an unnecessary `Unsaved...` / `Saving...` write because Tiptap normalized initial HTML on mount/switch. Added a `suppressUpdateRef` guard and normalized `lastSavedHtmlRef` baseline comparison in `src/components/RichEditor.tsx`.
4. **Fixed stale modal mode state in `UploadModal.tsx`:**
   - Caught that keeping `UploadModal` mounted meant `useState(initialMode)` ignored subsequent mode changes when switching between sidebar `Import File` (`new`) and toolbar `Insert file` (`append`). Added a `useEffect` reset whenever `open` or `initialMode` changes.

---

## 4. Verification of Correctness, UX Quality & Reliability

- **Static verification:** `npm run typecheck` (`tsc --noEmit`) with Cloudflare's generated `worker-configuration.d.ts` (`wrangler types`) and full production client + Worker builds (`npm run build`).
- **Automated testing:** `npm test` (Vitest) runs 9 real integration & unit tests against in-memory SQLite (`PRAGMA foreign_keys = ON`), proving auth cookies, Owner/Editor/Viewer `403` enforcement, `.txt`/`.md`/`.docx` ingestion, XSS stripping, version restore, and export.
- **Deployment hardening:** Enabled Cloudflare Workers Logs & Traces (`observability.enabled` + `observability.traces.enabled`), configured a cryptographically random `SESSION_SECRET` via `wrangler secret put`, and verified `wrangler deploy --dry-run` before deploying.
- **End-to-end live browser QA:** Verified the live production URL (`https://ajaia-docs.felnat-surjo.workers.dev`) in a real browser across creation, rich formatting, reload persistence, `.md` upload, Owner -> Viewer permission switching, read-only enforcement, and visual layout screenshots—with zero console errors and zero failed network requests.
