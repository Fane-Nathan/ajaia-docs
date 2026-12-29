# Ajaia Docs

[![Check](https://github.com/Fane-Nathan/ajaia-docs/actions/workflows/check.yml/badge.svg)](https://github.com/Fane-Nathan/ajaia-docs/actions/workflows/check.yml)

A small document editor for teams. Write, turn Word or Markdown files into documents, and share them with people who
can view or edit.

**Try it:** https://ajaia-docs.felnat-surjo.workers.dev (no sign-up, no password)

![A document open in the editor, with the list of documents on the left](screenshots/1-writing.png)

<table>
  <tr>
    <td width="50%"><img src="screenshots/2-word-file.png" alt="A Word file after the upload, with its headings, nested list and link"><br><b>A Word file becomes a document</b>, with its headings, nested lists and links</td>
    <td width="50%"><img src="screenshots/3-sharing.png" alt="The share window, with a choice between viewing and editing for each person"><br><b>Sharing:</b> each person can view, edit, or neither</td>
  </tr>
  <tr>
    <td><img src="screenshots/5-two-people.png" alt="A bar asks which of two versions should stay"><br><b>Two people changed the same text:</b> the app asks instead of overwriting one of them</td>
    <td><img src="screenshots/6-history.png" alt="An older version of the document, with a button to restore it"><br><b>History</b> keeps the other version, and every version you save</td>
  </tr>
  <tr>
    <td><img src="screenshots/4-view-only.png" alt="The same document for someone who can only view it"><br><b>View only:</b> the same document, opened by Alex</td>
    <td align="center"><img src="screenshots/7-phone.png" alt="The editor on a phone" width="220"><br><b>On a phone</b></td>
  </tr>
</table>

## Three minutes to see everything

The app opens as Felix. The name at the top right switches to someone else.

| Person | Email | Documents |
| --- | --- | --- |
| Felix Surjodinoto | `felix@ajaia.dev` | Owns *Q1 Product Brief* and *Engineering Tradeoffs*. Can edit *Customer Discovery Synthesis*. |
| Maya Lin | `maya@ajaia.dev` | Owns *Customer Discovery Synthesis*. Can edit *Q1 Product Brief*. |
| Alex Rivera | `alex@ajaia.dev` | Can view *Q1 Product Brief* and *Customer Discovery Synthesis*, but not change them. |

1. **Write.** Click **New document**, type a title and some text, and format it. Reload the page: it's still there.
   The button at the top left (or Ctrl+\\) hides the list, so the text has the whole window.
2. **Upload.** Click **Upload file** or drop a file anywhere on the page. There are three to try in
   [sample-files](sample-files). **Insert file** adds a file to the document that's open.
3. **Share.** Click **Share** and choose what Maya or Alex can do. Then switch to them: the document is under *Shared
   with me*, and Alex can only read it.
4. **Go back.** Click **History**, look at an older version, and restore it.
5. **Write at the same time.** Open one document as Felix, and as Maya in a private window. Change the text in both
   within a few seconds. Nobody is overwritten: the app asks which version should stay.

## Run it on your computer

With Docker, and nothing else installed:

```bash
docker compose up --build
```

Then open http://localhost:8787. If that port is taken, set another one with the variable `PORT`.

With Node.js 22.19 or newer:

```bash
npm install
npm run dev
```

Then open the address it prints, usually http://localhost:5173.

Either way it starts with the people and documents above. It needs no account, no key and no paid service.

| Command | What it does |
| --- | --- |
| `docker compose run --build --rm test` | Checks the types and runs the tests, in a container |
| `npm run check` | The same without Docker |
| `npm run smoke` | Uses the app at localhost:8787 from start to finish: sign-in, upload, sharing, conflicts, history, export |
| `docker compose down` | Stops the app. Documents stay, unless you add `--volumes`. |

After every push, GitHub runs the tests and uses the app in containers on a clean machine. It also checks that the
documents are still there in a new container.

## Files you can upload

| Type | What carries over |
| --- | --- |
| Word (`.docx`) | Headings, lists inside lists, numbering, bold, italic, underline, strikethrough, links, quotes, and the text in tables and text boxes |
| Markdown (`.md`) | Headings, lists, links, quotes, code, bold, italic, and what's ticked in a to-do list |
| Plain text (`.txt`) | Paragraphs and line breaks |

A file can have 5 MB, and a document about 150,000 words. Pictures and the layout of tables are left out. Any other
file is refused with the reason.

## Put it online

```bash
npx wrangler login
npx wrangler secret put SESSION_SECRET   # once; any long random text
npm run deploy
```

This updates the Cloudflare Worker and database named in `wrangler.jsonc`. For your own account, run
`npx wrangler d1 create ajaia-docs-db` first and put the id it prints there. The app creates its tables by itself.

## Where things are

```text
src/                 The page: React, with Tiptap as the editor
  components/        Workspace.tsx holds everything together
  lib/               Autosave, the open document, and the lists, each as one hook
worker/              The server: Hono on Cloudflare Workers
  app.ts             Every address of the API, with its permission check and validation
  lib/db.ts          Tables, demo data, queries, and what happens when two people edit
  lib/sanitize.ts    Makes HTML safe before it's stored
  lib/importers.ts   Uploads; word.ts reads .docx files
  lib/markdown.ts    Export to Markdown
shared/types.ts      What page and server send each other
tests/               39 tests, with a real SQLite database
scripts/smoke.mjs    Checks a running copy of the app
```

More to read: [what I built and what I left out](ARCHITECTURE.md), and [how I used AI](AI_WORKFLOW.md).
