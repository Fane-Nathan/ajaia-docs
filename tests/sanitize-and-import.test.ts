import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseUploadedFile } from "../worker/lib/importers";
import { htmlToMarkdown } from "../worker/lib/markdown";
import { countWords, htmlToPlainText, sanitizeHtml } from "../worker/lib/sanitize";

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

describe("sanitizeHtml against input made to break it", () => {
  /** Text, tags without attributes, and links to web or email addresses. Nothing else may ever come out. */
  const onlyOurOwnTags =
    /^(?:[^<>]|<\/?(?:p|strong|b|em|i|u|s|del|code|pre|h[1-4]|ul|ol|li|blockquote|a|span)>|<(?:br|hr)>|<ol start="\d+">|<a href="(?:https?:|mailto:)[^"<>]*" rel="noopener noreferrer" target="_blank">)*$/i;

  it("never lets leftovers join up into a new tag", () => {
    for (const dirty of [
      "<<x>img src=x onerror=alert(1)>",
      "<<script>script>alert(1)<</script>/script>",
      "<im<!-- -->g src=x onerror=alert(1)>",
      '<p title="><img src=x onerror=alert(1)>">hover</p>',
      "<svg/onload=alert(1)>",
      "<a href=' javascript:alert(1)'>x</a>",
      '<a href="java&#10;script:alert(1)">x</a>',
      "<img src=x onerror=alert(1)//",
    ]) {
      expect(sanitizeHtml(dirty), dirty).toMatch(onlyOurOwnTags);
    }
  });

  it("holds for thousands of random combinations, and cleaning twice changes nothing", () => {
    const pieces = ["<", ">", "</", "/>", '"', "'", "=", " ", "&", "&lt;", "&#60;", "<!--", "-->", "<p>", "</p>", "<x>"]
      .concat(["script", "<script>", "</script>", "<svg", "img src=x onerror=alert(1)", '<a href="', "javascript:"])
      .concat(["https://x.com/?a=1&b=2", "<br/>", "\u0000", "text", '<ol start="7" onclick="']);
    let seed = 42;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647; // Same sequence every time.
    for (let round = 0; round < 5000; round++) {
      const dirty = Array.from({ length: 12 }, () => pieces[Math.floor(random() * pieces.length)]).join("");
      const clean = sanitizeHtml(dirty);
      expect(clean, dirty).toMatch(onlyOurOwnTags);
      expect(sanitizeHtml(clean), dirty).toBe(clean);
    }
  });

  it("stays quick on a megabyte of tags that are never closed", () => {
    const started = Date.now();
    for (const piece of ["<script>", "<!--", '<a "', "<", "</script "]) sanitizeHtml(piece.repeat(1_000_000 / piece.length));
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("leaves text and link addresses exactly as they were, however often a document is saved", () => {
    expect(sanitizeHtml("<p>5 < 6 but 7 > 6</p>")).toBe("<p>5 &lt; 6 but 7 &gt; 6</p>");
    const once = sanitizeHtml('<p><a href="https://example.com/?a=1&amp;b=2">report</a></p>');
    expect(once).toContain('href="https://example.com/?a=1&amp;b=2"');
    expect(sanitizeHtml(sanitizeHtml(once))).toBe(once);
  });
});

describe("Numbered lists", () => {
  it("keep the number they start with, when saved and when exported", () => {
    const html = '<ol start="5"><li><p>Five</p></li><li><p>Six</p></li></ol>';
    expect(sanitizeHtml(html)).toBe(html);
    expect(htmlToMarkdown(html)).toBe("5. Five\n6. Six\n");
  });
});

describe("Markdown export", () => {
  it("reads like something a person would write", () => {
    const html =
      "<h2>Launch</h2><p>Ship <strong>fast </strong>and <em>clean</em>.</p>" +
      "<ul><li><p>one</p><ul><li><p>two</p></li></ul></li><li><p>three</p></li></ul>" +
      "<ol><li><p>first</p></li><li><p>second</p></li></ol><blockquote><p>Less, but better.</p></blockquote>";
    expect(htmlToMarkdown(html, "Plan")).toBe(
      "# Plan\n\n## Launch\n\nShip **fast** and *clean*.\n\n- one\n  - two\n- three\n\n1. first\n2. second\n\n> Less, but better.\n",
    );
  });

  it("brings the same document back when the exported file is uploaded again", async () => {
    // To the editor, <del> is <s>, and text in a list item is a paragraph with or without a <p>.
    const shape = (html: string) =>
      html.replace(/>\s+</g, "><").replace(/<(\/?)del>/g, "<$1s>").replace(/<li><p>([\s\S]*?)<\/p>/g, "<li>$1");
    for (const html of [
      "<h1>Types</h1><p>Use Array&lt;string&gt; or <code>Map&lt;K, V&gt;</code>, not <u>any</u>.</p>",
      "<h1>Lists</h1><ol><li><p>one</p><ul><li><p>a</p><ul><li><p>deep</p></li></ul></li><li><p>b</p></li></ul></li><li><p>two</p></li></ol>",
      "<h1>Marks</h1><p><strong>bold</strong>, <em>italic</em>, <s>gone</s>, <strong><u>both</u></strong> and 2 * 3 * 4 in snake_case</p>",
      "<h1>Quote</h1><blockquote><p>First.</p><p>Second.</p><ul><li><p>point</p></li></ul></blockquote><hr><p>After</p>",
      "<h1>Looks like Markdown</h1><p># not a heading</p><p>1. not a list</p><p>- nor this</p><p>*stars*, [brackets](x), `ticks`, &amp;copy; and C:\\temp</p>",
      "<h1>Code</h1><pre><code>if (a &lt; b) {\n  run(`now`);\n\n  // ```\n}\n</code></pre>",
      '<h1>Link</h1><p><a href="https://example.com/?a=1&amp;b=2" rel="noopener noreferrer" target="_blank">the report</a></p>',
    ]) {
      const file = new File([htmlToMarkdown(html)], "export.md");
      const { contentHtml } = await parseUploadedFile(file);
      expect(shape(contentHtml), await file.text()).toBe(shape(html));
    }
  });
});

describe("Uploading text and Markdown", () => {
  const upload = (name: string, ...content: BlobPart[]) => parseUploadedFile(new File(content, name));

  it("reads text files however Windows saved them", async () => {
    const text = "Café – 5 < 6";
    const utf16 = (littleEndian: boolean) => {
      const view = new DataView(new ArrayBuffer(2 + text.length * 2));
      [..."\ufeff" + text].forEach((char, i) => view.setUint16(i * 2, char.charCodeAt(0), littleEndian));
      return view.buffer;
    };
    const windows1252 = new Uint8Array([...text].map((char) => (char === "–" ? 0x96 : char.charCodeAt(0))));
    for (const content of [text, "\ufeff" + text, utf16(true), utf16(false), windows1252]) {
      expect((await upload("note.txt", content)).contentHtml).toBe("<p>Café – 5 &lt; 6</p>");
    }
  });

  it("keeps paragraphs, line breaks, and what is ticked in a to-do list", async () => {
    expect((await upload("a.txt", "One\r\nTwo\r\n\r\nThree\n")).contentHtml).toBe("<p>One<br>Two</p><p>Three</p>");
    const { contentHtml } = await upload("todo.md", "- [x] Done\n- [ ] Open\n");
    expect(htmlToPlainText(contentHtml)).toMatch(/^☑ Done\n+☐ Open$/);
  });

  it("takes the title from the first heading, or else from the file name", async () => {
    expect((await upload("x.md", "# Launch *plan*\n\nText")).title).toBe("Launch plan");
    expect((await upload("q3_team-notes.md", "Text")).title).toBe("q3 team notes");
  });

  it("explains what's wrong instead of making an empty or broken document", async () => {
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 13]);
    await expect(upload("empty.txt")).rejects.toThrow("This file is empty.");
    await expect(upload("spaces.txt", " \n\n ")).rejects.toThrow("There’s no text in this file.");
    await expect(upload("photo.md", "![Our team](team.png)")).rejects.toThrow("There’s no text in this file.");
    await expect(upload("picture.txt", picture)).rejects.toThrow("This isn’t a text file");
    await expect(upload("archive.zip", "x")).rejects.toThrow(".zip isn’t a file type we can open");
    await expect(upload("README", "x")).rejects.toThrow("This isn’t a file type we can open");
    await expect(upload("damaged.docx", "not a zip")).rejects.toThrow("This Word file can’t be opened.");
    await expect(upload("sheet.docx", zipSync({ "xl/workbook.xml": strToU8("<x/>") }))).rejects.toThrow("This isn’t a Word file");
    await expect(upload("big.txt", new Uint8Array(5 * 1024 * 1024 + 1))).rejects.toThrow("larger than 5 MB");
  });
});

describe("Uploading Word files", () => {
  const readWord = async (body: string, parts: Record<string, string> = {}) => {
    const files = { "word/document.xml": `<?xml version="1.0"?><w:document><w:body>${body}</w:body></w:document>`, ...parts };
    const zip = zipSync(Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)])));
    return (await parseUploadedFile(new File([zip], "test.docx"))).contentHtml;
  };
  const run = (text: string, format = "") => `<w:r><w:rPr>${format}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const paragraph = (content: string, properties = "") => `<w:p w:rsidR="00A1"><w:pPr>${properties}</w:pPr>${content}</w:p>`;
  const item = (text: string, list: number, level = 0) =>
    paragraph(run(text), `<w:numPr><w:ilvl w:val="${level}"/><w:numId w:val="${list}"/></w:numPr>`);

  /** List 1 has bullets on all levels, list 2 has numbers and then letters. */
  const numbering = `<w:numbering>
    <w:abstractNum w:abstractNumId="7"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
    <w:abstractNum w:abstractNumId="8"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="lowerLetter"/></w:lvl></w:abstractNum>
    <w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num><w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num>
  </w:numbering>`;

  it("finds headings by the style's built-in name, because its id depends on Word's language", async () => {
    const styles = `<w:styles>
      <w:style w:type="paragraph" w:styleId="berschrift1"><w:name w:val="heading 1"/></w:style>
      <w:style w:type="paragraph" w:styleId="Kapitel"><w:name w:val="Kapitel"/><w:basedOn w:val="berschrift1"/></w:style>
      <w:style w:type="paragraph" w:styleId="Zitat"><w:name w:val="Quote"/></w:style>
    </w:styles>`;
    const body =
      paragraph(run("Plan"), '<w:pStyle w:val="berschrift1"/>') +
      paragraph(run("Kapitel 1"), '<w:pStyle w:val="Kapitel"/>') +
      paragraph(run("Gut gesagt."), '<w:pStyle w:val="Zitat"/>');
    expect(await readWord(body, { "word/styles.xml": styles })).toBe(
      "<h1>Plan</h1><h1>Kapitel 1</h1><blockquote><p>Gut gesagt.</p></blockquote>",
    );
    expect(await readWord(paragraph(run("No styles"), '<w:pStyle w:val="Heading2"/>'))).toBe("<h2>No styles</h2>");
  });

  it("puts lists inside lists, and goes on counting after a paragraph in between", async () => {
    const body =
      item("Fruit", 1) + item("Apple", 1, 1) + item("Bread", 1) +
      item("First", 2) + item("Detail", 2, 1) + paragraph(run("By the way")) + item("Second", 2);
    expect(await readWord(body, { "word/numbering.xml": numbering })).toBe(
      "<ul><li><p>Fruit</p><ul><li><p>Apple</p></li></ul></li><li><p>Bread</p></li></ul>" +
        "<ol><li><p>First</p><ol><li><p>Detail</p></li></ol></li></ol><p>By the way</p>" +
        '<ol start="2"><li><p>Second</p></li></ol>',
    );
  });

  it("keeps formatting and links, and joins words that Word stored in pieces", async () => {
    const links = '<Relationships><Relationship Id="rId4" Target="https://ajaia.dev/?a=1&amp;b=2" TargetMode="External"/></Relationships>';
    const body = paragraph(
      run("Im", "<w:b/>") + run("portant", "<w:b/>") + run(" not bold ", '<w:b w:val="0"/>') + run("both", '<w:i/><w:u w:val="single"/>') +
        `<w:hyperlink r:id="rId4">${run("our site", '<w:u w:val="single"/>')}</w:hyperlink>`,
    );
    expect(await readWord(body, { "word/_rels/document.xml.rels": links })).toBe(
      "<p><strong>Important</strong> not bold <u><em>both</em></u>" +
        '<a href="https://ajaia.dev/?a=1&amp;b=2" rel="noopener noreferrer" target="_blank">our site</a></p>',
    );
  });

  it("shows what the reader of the file would see: no deleted text, and text boxes once", async () => {
    const box = `<w:r><mc:AlternateContent><mc:Choice><w:txbxContent>${paragraph(run("In the box"))}</w:txbxContent></mc:Choice><mc:Fallback>${paragraph(run("In the box"))}</mc:Fallback></mc:AlternateContent></w:r>`;
    const changes = '<w:del w:id="1"><w:r><w:delText>old</w:delText></w:r></w:del><w:moveFrom w:id="2"><w:r><w:t>moved</w:t></w:r></w:moveFrom>';
    expect(await readWord(paragraph(run("Before ") + changes + box + run("after")))).toBe("<p>In the box</p><p>Before after</p>");
  });

  it("stays quick on megabytes of broken XML", async () => {
    const started = performance.now();
    for (const junk of ["<", "<w:p", "a", "<w:p ", "<w:p><w:r><w:t>"]) {
      await readWord(paragraph(run("Text")) + junk.repeat(2_000_000 / junk.length));
    }
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
