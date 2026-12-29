import { describe, expect, it } from "vitest";
import { convertDocxBytesToHtml, ImportValidationError, parseUploadedFile } from "../worker/lib/importers";
import { countWords, htmlToMarkdown, htmlToPlainText, sanitizeHtml } from "../worker/lib/sanitize";

describe("HTML sanitization & Markdown export", () => {
  it("strips dangerous tags, event handlers, and unsafe link protocols while preserving rich formatting", () => {
    const dirty = [
      "<h1>Title</h1>",
      '<p onclick="alert(1)">Hello <strong>world</strong> <em>italic</em> <u>underlined</u></p>',
      "<script>fetch('https://evil.example')</script>",
      '<iframe src="https://evil.example"></iframe>',
      '<a href="javascript:alert(1)">bad link</a>',
      '<a href="https://ajaia.dev/docs" onmouseover="hack()">good link</a>',
    ].join("");

    const clean = sanitizeHtml(dirty);
    expect(clean).toContain("<h1>Title</h1>");
    expect(clean).toContain("<strong>world</strong>");
    expect(clean).toContain("<em>italic</em>");
    expect(clean).toContain("<u>underlined</u>");
    expect(clean).not.toContain("onclick");
    expect(clean).not.toContain("onmouseover");
    expect(clean).not.toContain("<script");
    expect(clean).not.toContain("<iframe");
    expect(clean).not.toContain("javascript:");
    expect(clean).toContain('href="https://ajaia.dev/docs"');
  });

  it("extracts accurate plain text, word counts, and clean Markdown", () => {
    const html =
      "<h1>Roadmap</h1><p>Ship <strong>fast</strong> and <em>clean</em>.</p><ul><li><p>Editor</p></li><li><p>Sharing</p></li></ul>";
    const plain = htmlToPlainText(html);
    expect(countWords(plain)).toBe(7);

    const md = htmlToMarkdown(html, "Roadmap");
    expect(md).toContain("# Roadmap");
    expect(md).toContain("**fast**");
    expect(md).toContain("*clean*");
    expect(md).toContain("- Editor");
    expect(md).toContain("- Sharing");
  });
});

describe("File importer validation", () => {
  it("rejects corrupted .docx files that lack a ZIP header", () => {
    const fakeBytes = new TextEncoder().encode("not a zip archive");
    expect(() => convertDocxBytesToHtml(fakeBytes)).toThrow(ImportValidationError);
  });

  it("rejects empty files and unsupported extensions", async () => {
    const empty = new File([""], "empty.txt", { type: "text/plain" });
    await expect(parseUploadedFile(empty)).rejects.toThrow("empty");

    const unsupported = new File(["binary"], "archive.zip", { type: "application/zip" });
    await expect(parseUploadedFile(unsupported)).rejects.toThrow("Unsupported file type");
  });
});
