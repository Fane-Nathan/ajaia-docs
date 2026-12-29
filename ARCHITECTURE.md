# Architecture note

## What I prioritized, and why

The brief is open on purpose, so I built around one question: **would a team trust this with a real document?**

1. **Writing.** That's where people spend their time. The page is the window, the list of documents can be hidden,
   and everything saves by itself.
2. **Not losing text.** A failed save says so, and the document stays open until it worked. When two people change the
   same text, the app asks instead of overwriting one of them. Inserting a file or going back to an older version
   keeps a copy first.
3. **Bringing in what a team already has.** Word, Markdown and text files become documents you can go on editing.
4. **Clear access.** *My documents* and *Shared with me* are separate lists. There's an owner, people who can edit, and
   people who can view. The server checks this on every request, not only the buttons.
5. **Easy to try and to run.** No sign-up, no costs, and one command starts it in a container.

## What I left out on purpose

- **Typing together live, with several cursors.** The biggest cut. It needs a different way to store documents (every
  change instead of the text) and a live connection per document. Half of it would put people's text at risk. Instead,
  the app notices when two people changed the same document, asks which version should stay, and puts the other one
  into History.
- **Comments and suggestions.** Almost a second product on top of the text.
- **Passwords.** Showing how sharing works takes several people, and you should be able to switch between them in a
  second. The sign-in is a stand-in. The access rules behind it are real.
- **Pictures and tables.** They need file storage and editing tools of their own. Uploads keep the text of a table, and
  the upload window says that its layout is lost.
- **Linked notes, plugins and the like.** Halfway through I wanted this to be as versatile as Obsidian. I dropped the
  idea: it would have been a little of everything and nothing done well.

From the optional list, the app has version history, export, and roles for viewing and editing. History is the one I'd
defend: it's the safety net for everything under "Not losing text". The other two were small, and I stopped there.

## How it fits together

```text
Browser             React, Tiptap (the editor), Tailwind
   |                JSON, with a signed cookie that says who you are
   v
Cloudflare Worker   Hono: permissions, validation, uploads, export. Also serves the page.
   |                SQL
   v
Cloudflare D1       SQLite: users, documents, document_shares, document_versions
```

In Docker, the same build runs in workerd, the runtime Cloudflare itself uses, with the database in a volume.

## Decisions, and what they cost

- **Documents are stored as HTML.** Uploads turn into it, exports start from it, and the history can show it without
  converting anything. *The cost:* HTML from outside can carry scripts. So the server never stores what it's given. It
  reads it once, writes every allowed tag itself, and turns everything else into plain text.
- **Conflicts are detected, not prevented by locks.** Every save says which text it started from, as a short hash. If
  that's no longer the current text, nothing is written and the person decides. The comparison is part of the SQL
  `UPDATE`, so two saves in the same moment can't both win. *The cost:* you choose between two whole versions; they
  aren't merged.
- **My own reader for Word files.** It only has to understand what this editor can show, which takes 340 lines and no
  large library. *The cost:* the list of what it leaves out, stated in the app.
- **Cloudflare Workers and D1.** Free for reviewers, always awake, and the same SQLite locally and live. *The cost:* a
  row can have 2 MB, which limits a document to about 150,000 words. The app says so instead of failing.
- **Tests run on real SQLite, not on made-up answers.** So wrong SQL, broken references and permission mistakes show up
  in under a second. What a stand-in can't prove is checked in the containers after every push.

## Good to know

- Anyone with the address can sign in as anyone. That's fine for a demo and not for real documents.
- Changes by other people show up within ten seconds, not instantly.

## With another 2 to 4 hours

1. **Real sign-in** by email link, because sharing is only as safe as the sign-in.
2. **Browser tests in the repository.** I used 32 of them during development, but as quick scripts. They belong in the
   check that runs on every push.
3. **Tables**, in the editor and from Word. They're the most noticeable loss in uploads today.
4. **Showing who else has a document open.** The first step towards typing together.
