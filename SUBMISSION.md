# Ajaia Docs: submission

**Candidate:** Felix Nathaniel Surjodinoto

**Try it:** https://ajaia-docs.felnat-surjo.workers.dev (no sign-up, no password)

**Code:** https://github.com/Fane-Nathan/ajaia-docs (the same as in `ajaia-docs-source.zip`)

**Video:** the link is in `WALKTHROUGH_VIDEO.txt`

A small document editor for teams: write, turn Word or Markdown files into documents, and share them with people who
can view or edit.

## What's in this folder

- `SUBMISSION.md`: this overview
- `README.md`: a three-minute tour, how to run the project, and which files can be uploaded
- `ARCHITECTURE.md`: what I prioritized, what I left out, and why
- `AI_WORKFLOW.md`: which AI tools I used, what I rejected, and how I checked the result
- `WALKTHROUGH_VIDEO.txt`: the link to the video
- `ajaia-docs-source.zip`: the complete source code with tests and container setup
- `sample-files/`: a Word, a Markdown and a text file to try the upload with
- `screenshots/`: seven pictures of the app, in case you want a quick look first

## Test accounts

The app opens as Felix. The name at the top right switches to someone else, without a password.

- **Felix Surjodinoto** (`felix@ajaia.dev`) owns *Q1 Product Brief* and *Engineering Tradeoffs*, and can edit
  *Customer Discovery Synthesis*
- **Maya Lin** (`maya@ajaia.dev`) owns *Customer Discovery Synthesis*, and can edit *Q1 Product Brief*
- **Alex Rivera** (`alex@ajaia.dev`) can view both shared documents, but not change them

To see sharing in a minute: click **Share**, let Alex view a document, then click **Test as Alex** next to the name.

## Run it on your computer

With Docker, unpack the source and run:

```bash
docker compose up --build
```

Then open http://localhost:8787. Without Docker, use Node.js 22.19 or newer: `npm install`, then `npm run dev`.
Nothing to pay for, no keys, no accounts.

## What works

- **Documents:** create, rename, edit, delete, search. Bold, italic, underline, strikethrough, three heading sizes,
  lists, links, quotes, code. Everything saves by itself and is still there after a reload.
- **Uploads:** `.docx`, `.md` and `.txt` up to 5 MB, as a new document or added to an open one. Other files are refused
  with the reason.
- **Sharing:** an owner, people who can edit, and people who can only view. Owned and shared documents are separate
  lists. The server enforces it.
- **Two people at once:** nobody's changes are overwritten without asking.
- **Extras:** version history with restore, and export to Markdown, HTML and PDF (through printing).
- **Quality:** 39 automated tests, and a full check in containers after every push.

## What's incomplete

- There's no real sign-in. Anyone can use any account, so please don't put real documents in the demo.
- People can't type in the same document live. Changes by others show up within ten seconds, and if two people change
  the same text, you choose between the two versions.
- Pictures and the layout of tables are lost in uploads.
- There are no comments.

These are choices, not accidents. `ARCHITECTURE.md` explains each one.

## With another 2 to 4 hours

1. Real sign-in by email link
2. Browser tests in the repository, as part of the check after every push
3. Tables, in the editor and from Word
4. Showing who else has a document open
