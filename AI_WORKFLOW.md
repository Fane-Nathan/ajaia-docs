# How I used AI

## Tools

- **Google Antigravity with Gemini** built the first working version: project setup, database, API, a first interface,
  and the first deployment.
- **Claude Code with Claude Opus 5.6** took over that code. It redesigned the interface, tried to break the first
  version, fixed what broke, and wrote the container setup, the check on GitHub and drafts of these notes.

I decided what to build and what to leave out, judged the result on my own screen, and had both work on one codebase
with one history in Git.

## Where it saved the most time

- **The parts every app needs.** Routes, tables, types and a test setup existed within the first hour. That left time
  for the parts that make this app worth using.
- **Reading Word files.** Finding out how Word stores nested lists, links and tracked changes normally means a long read
  through its file format. Claude wrote a reader in minutes, and a file made by Word itself showed whether it was right.
- **Looking for mistakes.** Claude wrote throwaway scripts that use the app in a real browser: typing, a failing
  network, two people at once, a phone. 32 of these checks run in 35 seconds. Written by hand, they
  wouldn't be worth it for a project this size.

## What I changed or rejected

- **The look.** The first interface was the dashboard every AI makes. I had it redesigned around writing, and then
  rejected the wide margins three times, until the page simply filled the window.
- **A safety filter that wasn't safe.** The first version removed dangerous tags from uploaded text and called itself
  "XSS-safe". One line, `<<x>img src=x onerror=...>`, got through as working code, because removing a tag joined the
  rest into a new one. It's now built the other way around: only tags the server writes itself can come out.
- **Saving that lost other people's work.** Whoever saved last won, without a word. Now the app asks, and keeps the
  other version in History.
- **Quiet damage.** Links with an "&" got longer with every save. Word lists inside lists came out flat. A text file
  saved as UTF-16 turned into gibberish. A Word file with only a picture became an empty document. No error message
  for any of it, and all tests were green.
- **"It's just a flaky test."** One test failed in 4 of 24 runs. The cause was in the app: versions saved in the same
  millisecond came back in random order. Later, a few browser checks failed only when all ran at once, and Claude put
  it down to a busy computer. That was true for two of them. The third was a real bug: a history that reopened after
  you had closed it.
- **My own idea.** Halfway through I asked for the versatility of Obsidian. I took it back, because the brief asks for
  depth and that was breadth.

## How I checked it

- **Correctness.** 39 automated tests run against a real SQLite database: who may do what, uploads, two people editing,
  5,000 random attempts to get a script through, and Markdown that comes back unchanged after export and upload.
- **Reliability.** After every push, GitHub builds the containers on a clean machine, runs the tests, uses the app from
  start to finish, replaces the container, and checks that the documents are still there.
- **User experience.** I reviewed it on my own screen and sent it back until writing felt right. On top of that came
  the 32 browser checks and an automatic accessibility check of 20 screens. These were scripts for development and
  aren't in the repository.

What I take from it: AI writes code that works in the demo very quickly. The work that's left is asking what happens
when two people save at once, when the network fails, or when the file is odd.
