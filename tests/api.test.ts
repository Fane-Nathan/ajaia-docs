import { describe, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import { createApp, type AppBindings } from "../worker/app";
import { createInMemoryD1 } from "./helpers/sqlite-d1";
import type { DocumentDetail, DocumentsListResponse, DocumentVersion } from "../shared/types";

function makeTestHarness() {
  const app = createApp();
  const env: AppBindings = {
    DB: createInMemoryD1(),
    SESSION_SECRET: "test-secret-key-at-least-32-characters-long",
  };

  async function req(path: string, init?: RequestInit & { cookie?: string }) {
    const headers = new Headers(init?.headers);
    if (init?.cookie) headers.set("Cookie", init.cookie);
    const request = new Request(`https://ajaia-docs.test${path}`, {
      ...init,
      headers,
    });
    return app.fetch(request, env);
  }

  async function loginAs(email: string, name?: string): Promise<string> {
    const res = await req("/api/session/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, ...(name ? { name } : {}) }),
    });
    expect(res.status).toBe(200);
    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();
    return setCookie!.split(";")[0];
  }

  /** Sends JSON as somebody, and reads the answer. */
  async function call<T>(cookie: string, method: string, path: string, body?: unknown) {
    const headers = { "Content-Type": "application/json" };
    const res = await req(path, { method, cookie, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as T };
  }

  return { req, loginAs, call };
}

function buildSampleDocxBytes(): Uint8Array {
  const numberingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
    <w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>
    <w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>
    <w:num w:numId="2"><w:abstractNumId w:val="2"/></w:num>
  </w:numbering>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
  <w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
    <w:body>
      <w:p>
        <w:pPr><w:pStyle w:val="Heading1"/></w:pPr>
        <w:r><w:t>Launch Spec</w:t></w:r>
      </w:p>
      <w:p>
        <w:r><w:rPr><w:b/></w:rPr><w:t>Bold</w:t></w:r>
        <w:r><w:t xml:space="preserve"> and </w:t></w:r>
        <w:r><w:rPr><w:i/><w:u w:val="single"/></w:rPr><w:t>italic underlined</w:t></w:r>
      </w:p>
      <w:p>
        <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>
        <w:r><w:t>First bullet</w:t></w:r>
      </w:p>
      <w:p>
        <w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="2"/></w:numPr></w:pPr>
        <w:r><w:t>Step one</w:t></w:r>
      </w:p>
    </w:body>
  </w:document>`;

  return zipSync({
    "word/document.xml": strToU8(documentXml),
    "word/numbering.xml": strToU8(numberingXml),
  });
}

describe("Ajaia Docs API & Persistence", () => {
  it("enforces authentication and rejects tampered session cookies", async () => {
    const { req, loginAs } = makeTestHarness();

    const unauth = await req("/api/docs");
    expect(unauth.status).toBe(401);

    const cookie = await loginAs("felix@ajaia.dev");
    const tampered = `${cookie.slice(0, -4)}XXXX`;
    const rejected = await req("/api/docs", { cookie: tampered });
    expect(rejected.status).toBe(401);

    const ok = await req("/api/docs", { cookie });
    expect(ok.status).toBe(200);
    const lists = (await ok.json()) as DocumentsListResponse;
    expect(lists.owned.length).toBeGreaterThanOrEqual(2);
    expect(lists.shared.length).toBeGreaterThanOrEqual(1);
  });

  it("creates, edits, sanitizes rich HTML, persists, and searches documents", async () => {
    const { req, loginAs } = makeTestHarness();
    const felix = await loginAs("felix@ajaia.dev");

    const createRes = await req("/api/docs", {
      method: "POST",
      cookie: felix,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "RFC: Search Index" }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as DocumentDetail;
    expect(created.title).toBe("RFC: Search Index");
    expect(created.access).toBe("owner");

    const patchRes = await req(`/api/docs/${created.id}`, {
      method: "PATCH",
      cookie: felix,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "RFC: Search Index v2",
        contentHtml:
          '<h1>Summary</h1><p><strong>Fast</strong> <em>full-text</em> <u>queries</u>.<script>alert(1)</script><a href="javascript:alert(2)">bad</a></p><ul><li><p>SQLite FTS</p></li></ul>',
        createSnapshot: true,
        snapshotSummary: "Draft complete",
      }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as DocumentDetail;
    expect(updated.title).toBe("RFC: Search Index v2");
    expect(updated.contentHtml).toContain("<strong>Fast</strong>");
    expect(updated.contentHtml).toContain("<u>queries</u>");
    expect(updated.contentHtml).not.toContain("<script");
    expect(updated.contentHtml).not.toContain("javascript:");

    // Reload from DB and verify persistence + search
    const reloadRes = await req(`/api/docs/${created.id}`, { cookie: felix });
    expect(reloadRes.status).toBe(200);
    const reloaded = (await reloadRes.json()) as DocumentDetail;
    expect(reloaded.title).toBe("RFC: Search Index v2");
    expect(reloaded.wordCount).toBeGreaterThanOrEqual(5);

    const searchRes = await req("/api/docs?q=SQLite", { cookie: felix });
    const searchData = (await searchRes.json()) as DocumentsListResponse;
    expect(searchData.owned.some((d) => d.id === created.id)).toBe(true);
  });

  it("enforces Owner / Editor / Viewer sharing permissions end-to-end", async () => {
    const { req, loginAs } = makeTestHarness();
    const felix = await loginAs("felix@ajaia.dev");
    const alex = await loginAs("alex@ajaia.dev");

    // Felix creates a private doc
    const createRes = await req("/api/docs", {
      method: "POST",
      cookie: felix,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Board Deck Notes", contentHtml: "<p>Confidential draft</p>" }),
    });
    const doc = (await createRes.json()) as DocumentDetail;

    // Alex cannot read or edit an unshared doc
    expect((await req(`/api/docs/${doc.id}`, { cookie: alex })).status).toBe(403);
    expect(
      (
        await req(`/api/docs/${doc.id}`, {
          method: "PATCH",
          cookie: alex,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "Hacked" }),
        })
      ).status,
    ).toBe(403);

    // Felix shares with Alex as Viewer
    const shareRes = await req(`/api/docs/${doc.id}/shares`, {
      method: "POST",
      cookie: felix,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "alex@ajaia.dev", permission: "viewer" }),
    });
    expect(shareRes.status).toBe(200);

    // Alex sees doc under shared[], NOT owned[], and can read but NOT edit or delete
    const alexList = (await (await req("/api/docs", { cookie: alex })).json()) as DocumentsListResponse;
    expect(alexList.owned.some((d) => d.id === doc.id)).toBe(false);
    const sharedEntry = alexList.shared.find((d) => d.id === doc.id);
    expect(sharedEntry?.access).toBe("viewer");

    const viewerRead = await req(`/api/docs/${doc.id}`, { cookie: alex });
    expect(viewerRead.status).toBe(200);

    const viewerEdit = await req(`/api/docs/${doc.id}`, {
      method: "PATCH",
      cookie: alex,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentHtml: "<p>Unauthorized edit</p>" }),
    });
    expect(viewerEdit.status).toBe(403);

    // Felix upgrades Alex to Editor
    const upgradeRes = await req(`/api/docs/${doc.id}/shares`, {
      method: "POST",
      cookie: felix,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "alex@ajaia.dev", permission: "editor" }),
    });
    expect(upgradeRes.status).toBe(200);

    // Alex can now edit, but still cannot delete or manage shares
    const editorEdit = await req(`/api/docs/${doc.id}`, {
      method: "PATCH",
      cookie: alex,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contentHtml: "<p>Approved collaborator edit</p>" }),
    });
    expect(editorEdit.status).toBe(200);

    const editorDelete = await req(`/api/docs/${doc.id}`, { method: "DELETE", cookie: alex });
    expect(editorDelete.status).toBe(403);

    const editorShare = await req(`/api/docs/${doc.id}/shares`, {
      method: "POST",
      cookie: alex,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "maya@ajaia.dev", permission: "viewer" }),
    });
    expect(editorShare.status).toBe(403);

    // Felix revokes Alex's access
    const revokeRes = await req(`/api/docs/${doc.id}/shares/usr_alex`, {
      method: "DELETE",
      cookie: felix,
    });
    expect(revokeRes.status).toBe(200);
    expect((await req(`/api/docs/${doc.id}`, { cookie: alex })).status).toBe(403);
  });

  it("imports .md, .txt, and .docx files into rich documents and rejects invalid uploads", async () => {
    const { req, loginAs } = makeTestHarness();
    const felix = await loginAs("felix@ajaia.dev");

    // 1. Markdown upload with formatting + XSS attempt
    const mdForm = new FormData();
    mdForm.append(
      "file",
      new File(
        ["# Sprint Plan\n\n- **Ship editor**\n- *Verify sharing*\n\n<script>evil()</script>"],
        "sprint-plan.md",
        { type: "text/markdown" },
      ),
    );
    const mdRes = await req("/api/docs/import", { method: "POST", cookie: felix, body: mdForm });
    expect(mdRes.status).toBe(201);
    const mdBody = (await mdRes.json()) as { document: DocumentDetail };
    expect(mdBody.document.title).toBe("Sprint Plan");
    expect(mdBody.document.sourceFilename).toBe("sprint-plan.md");
    expect(mdBody.document.contentHtml).toContain("<strong>Ship editor</strong>");
    expect(mdBody.document.contentHtml).not.toContain("<script");

    // 2. Real .docx upload (OOXML archive)
    const docxBytes = buildSampleDocxBytes();
    const docxBuffer = docxBytes.buffer.slice(
      docxBytes.byteOffset,
      docxBytes.byteOffset + docxBytes.byteLength,
    ) as ArrayBuffer;
    const docxForm = new FormData();
    docxForm.append(
      "file",
      new File([docxBuffer], "launch-spec.docx", {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    );
    const docxRes = await req("/api/docs/import", { method: "POST", cookie: felix, body: docxForm });
    expect(docxRes.status).toBe(201);
    const docxBody = (await docxRes.json()) as { document: DocumentDetail };
    expect(docxBody.document.title).toBe("Launch Spec");
    expect(docxBody.document.contentHtml).toContain("<h1>Launch Spec</h1>");
    expect(docxBody.document.contentHtml).toContain("<strong>Bold</strong>");
    expect(docxBody.document.contentHtml).toContain("<u>");
    expect(docxBody.document.contentHtml).toContain("<ul>");
    expect(docxBody.document.contentHtml).toContain("<ol>");

    // 3. Append .txt file into existing document
    const txtForm = new FormData();
    txtForm.append("file", new File(["Appendix paragraph\nLine two"], "appendix.txt", { type: "text/plain" }));
    txtForm.append("mode", "append");
    txtForm.append("documentId", docxBody.document.id);
    const appendRes = await req("/api/docs/import", { method: "POST", cookie: felix, body: txtForm });
    expect(appendRes.status).toBe(200);
    const appendBody = (await appendRes.json()) as { document: DocumentDetail };
    expect(appendBody.document.contentHtml).toContain("Appendix paragraph<br>Line two");

    // 4. Reject unsupported file extension
    const badForm = new FormData();
    badForm.append("file", new File(["%PDF-1.7"], "manual.pdf", { type: "application/pdf" }));
    const badRes = await req("/api/docs/import", { method: "POST", cookie: felix, body: badForm });
    expect(badRes.status).toBe(400);
    const badJson = (await badRes.json()) as { error: string };
    expect(badJson.error).toContain("isn’t a file type we can open");
  });

  it("refuses more text than the database can hold, and says so", async () => {
    const { req, loginAs, call } = makeTestHarness();
    const felix = await loginAs("felix@ajaia.dev");
    const tooMuch = "Lorem ipsum. ".repeat(80_000);

    const form = new FormData();
    form.append("file", new File([tooMuch], "novel.txt"));
    const upload = await req("/api/docs/import", { method: "POST", cookie: felix, body: form });
    expect(upload.status).toBe(413);
    expect(((await upload.json()) as { error: string }).error).toContain("too much text for one document");

    const { body: doc } = await call<DocumentDetail>(felix, "POST", "/api/docs", { contentHtml: "<p>Short</p>" });
    expect((await call(felix, "PATCH", `/api/docs/${doc.id}`, { contentHtml: `<p>${tooMuch}</p>` })).status).toBe(413);
    expect((await call<DocumentDetail>(felix, "GET", `/api/docs/${doc.id}`)).body.contentHtml).toBe("<p>Short</p>");
  });

  it("records and restores version snapshots and exports Markdown", async () => {
    const { req, loginAs } = makeTestHarness();
    const felix = await loginAs("felix@ajaia.dev");

    const created = (await (
      await req("/api/docs", {
        method: "POST",
        cookie: felix,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Changelog", contentHtml: "<h1>v1</h1><p>Initial release</p>" }),
      })
    ).json()) as DocumentDetail;

    await req(`/api/docs/${created.id}`, {
      method: "PATCH",
      cookie: felix,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contentHtml: "<h1>v2</h1><p>Updated release</p>",
        createSnapshot: true,
        snapshotSummary: "Release v2",
      }),
    });

    const versionsData = (await (
      await req(`/api/docs/${created.id}/versions`, { cookie: felix })
    ).json()) as { versions: DocumentVersion[] };
    expect(versionsData.versions.length).toBe(2);

    const oldest = versionsData.versions[versionsData.versions.length - 1];
    const restoreRes = await req(`/api/docs/${created.id}/versions/${oldest.id}/restore`, {
      method: "POST",
      cookie: felix,
    });
    expect(restoreRes.status).toBe(200);
    const restored = (await restoreRes.json()) as DocumentDetail;
    expect(restored.contentHtml).toContain("Initial release");

    const exportRes = await req(`/api/docs/${created.id}/export?format=md`, { cookie: felix });
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-disposition")).toContain("changelog.md");
    const md = await exportRes.text();
    expect(md).toContain("# v1");
    expect(md).toContain("Initial release");
  });
});

describe("Two people editing the same document", () => {
  async function shareWithMaya() {
    const { loginAs, call } = makeTestHarness();
    const felix = await loginAs("felix@ajaia.dev");
    const maya = await loginAs("maya@ajaia.dev");
    const { body: doc } = await call<DocumentDetail>(felix, "POST", "/api/docs", {
      title: "Plan",
      contentHtml: "<p>Start</p>",
    });
    await call(felix, "POST", `/api/docs/${doc.id}/shares`, { email: "maya@ajaia.dev", permission: "editor" });

    const url = `/api/docs/${doc.id}`;
    return {
      felix,
      maya,
      revision: doc.revision,
      save: (person: string, change: object) => call<DocumentDetail>(person, "PATCH", url, change),
      stored: async () => (await call<DocumentDetail>(felix, "GET", url)).body,
      history: async () =>
        (await call<{ versions: DocumentVersion[] }>(felix, "GET", `${url}/versions`)).body.versions,
    };
  }

  it("refuses to save over text that changed in the meantime", async () => {
    const { felix, maya, revision, save, stored } = await shareWithMaya();
    expect((await save(maya, { contentHtml: "<p>Maya</p>", basedOn: revision })).status).toBe(200);
    expect((await save(felix, { contentHtml: "<p>Felix</p>", basedOn: revision })).status).toBe(409);
    expect((await stored()).contentHtml).toBe("<p>Maya</p>");
  });

  it.each([
    ["keep-mine", "<p>Felix</p>", "<p>Maya</p>", "Someone else’s version, set aside"],
    ["keep-theirs", "<p>Maya</p>", "<p>Felix</p>", "Set aside for someone else’s version"],
  ])("%s: one version stays, the other goes to history with a label", async (onConflict, kept, setAside, label) => {
    const { felix, maya, revision, save, stored, history } = await shareWithMaya();
    await save(maya, { contentHtml: "<p>Maya</p>", basedOn: revision });
    const answer = await save(felix, { contentHtml: "<p>Felix</p>", basedOn: revision, onConflict });

    expect(answer.status).toBe(200);
    expect(answer.body.contentHtml).toBe(kept);
    expect((await stored()).contentHtml).toBe(kept);
    const versions = await history();
    expect(versions.map((version) => version.contentHtml)).toEqual([setAside, "<p>Start</p>"]);
    expect(versions[0].summary).toBe(label);

    // From here on Felix is up to date again.
    const next = await save(felix, { contentHtml: "<p>More</p>", basedOn: answer.body.revision });
    expect(next.status).toBe(200);
  });

  it("lets only one of two saves through when they arrive together", async () => {
    const { felix, maya, revision, save } = await shareWithMaya();
    const answers = await Promise.all([
      save(felix, { contentHtml: "<p>Felix</p>", basedOn: revision }),
      save(maya, { contentHtml: "<p>Maya</p>", basedOn: revision }),
    ]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409]);
  });

  it("doesn't let a new title get in the way of new text", async () => {
    const { felix, maya, revision, save, stored } = await shareWithMaya();
    await save(maya, { title: "Better title" });
    expect((await save(felix, { contentHtml: "<p>Felix</p>", basedOn: revision })).status).toBe(200);
    expect(await stored()).toMatchObject({ title: "Better title", contentHtml: "<p>Felix</p>" });
  });
});

describe("Version history", () => {
  it("lists versions in the order they were saved, even within the same millisecond", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T12:00:00Z") });
    try {
      const { loginAs, call } = makeTestHarness();
      const felix = await loginAs("felix@ajaia.dev");
      const { body: doc } = await call<DocumentDetail>(felix, "POST", "/api/docs", { title: "Fast" });
      for (const snapshotSummary of ["first", "second", "third"]) {
        await call(felix, "PATCH", `/api/docs/${doc.id}`, { createSnapshot: true, snapshotSummary });
      }
      const { body } = await call<{ versions: DocumentVersion[] }>(felix, "GET", `/api/docs/${doc.id}/versions`);
      expect(body.versions.map((version) => version.summary)).toEqual(["third", "second", "first", "Created document"]);
    } finally {
      vi.useRealTimers();
    }
  });
});
