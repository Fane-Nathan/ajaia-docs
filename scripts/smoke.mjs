/**
 * Uses a running copy of the app the way a browser would, and checks that everything important works together:
 *
 *   npm run smoke                                    the app in Docker
 *   npm run smoke -- https://example.workers.dev     any other address
 *
 * The tests run against a stand-in for the database. This is the check on the real thing. It signs in as two of the
 * demo people and deletes the document it made, so nothing stays behind.
 */
import assert from "node:assert/strict";

const address = (process.argv[2] ?? "http://localhost:8787").replace(/\/$/, "");
const step = (text) => console.log(`  ok  ${text}`);

async function signIn(email) {
  const response = await fetch(`${address}/api/session/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  assert.equal(response.status, 200, `signing in as ${email}`);
  const cookie = response.headers.get("set-cookie").split(";")[0];

  return async (method, path, body) => {
    const isForm = body instanceof FormData;
    const answer = await fetch(address + path, {
      method,
      headers: { cookie, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
      body: isForm ? body : body && JSON.stringify(body),
    });
    const isJson = answer.headers.get("content-type")?.includes("json");
    return { status: answer.status, body: isJson ? await answer.json() : await answer.text() };
  };
}

console.log(`Checking ${address}`);
const page = await fetch(address);
assert.match(await page.text(), /<div id="root">/, "the page itself");
step("the page loads");

const [felix, maya] = await Promise.all([signIn("felix@ajaia.dev"), signIn("maya@ajaia.dev")]);
step("two people can sign in");

const file = new FormData();
file.append("file", new File(["# Smoke test\n\n- **bold**\n- 5 < 6\n"], "smoke-test.md"));
const upload = await felix("POST", "/api/docs/import", file);
assert.equal(upload.status, 201, upload.body.error);
const { id, revision, title } = upload.body.document;
const path = `/api/docs/${id}`;

try {
  assert.equal(title, "Smoke test");
  assert.match(upload.body.document.contentHtml, /<strong>bold<\/strong>.*5 &lt; 6/s);
  step("an uploaded file becomes a document");

  assert.equal((await maya("GET", path)).status, 403);
  step("nobody else can open it");

  await felix("POST", `${path}/shares`, { email: "maya@ajaia.dev", permission: "viewer" });
  assert.equal((await maya("GET", path)).status, 200);
  assert.equal((await maya("PATCH", path, { contentHtml: "<p>x</p>" })).status, 403);
  step("sharing for viewing lets her read, not write");

  await felix("POST", `${path}/shares`, { email: "maya@ajaia.dev", permission: "editor" });
  const edit = await maya("PATCH", path, { contentHtml: "<p>From Maya</p>", basedOn: revision });
  assert.equal(edit.status, 200, edit.body.error);
  assert.equal((await felix("GET", path)).body.contentHtml, "<p>From Maya</p>");
  step("sharing for editing lets her write, and it's saved");

  assert.equal((await felix("PATCH", path, { contentHtml: "<p>Old</p>", basedOn: revision })).status, 409);
  step("an edit based on old text doesn't overwrite hers");

  const versions = (await felix("GET", `${path}/versions`)).body.versions;
  const restored = await felix("POST", `${path}/versions/${versions.at(-1).id}/restore`);
  assert.match(restored.body.contentHtml, /<strong>bold/);
  step("an earlier version comes back");

  assert.match((await felix("GET", `${path}/export?format=md`)).body, /^# Smoke test\n\n- \*\*bold\*\*\n- 5 < 6\n/);
  step("the export matches the uploaded file");
} finally {
  await felix("DELETE", path);
}
assert.equal((await felix("GET", path)).status, 404);
step("deleting it works");
console.log("Everything works.");
