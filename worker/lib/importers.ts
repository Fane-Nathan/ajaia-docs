import { Marked } from "marked";
import { MAX_IMPORT_BYTES, SUPPORTED_IMPORT_EXTENSIONS } from "../../shared/types";
import { UserFacingError } from "./errors";
import { decodeHtmlEntities, escapeHtml, htmlToPlainText, sanitizeHtml } from "./sanitize";
import { wordToHtml } from "./word";

export interface ImportedDocument {
  title: string;
  contentHtml: string;
  filename: string;
  mimeType: string;
}

/** The file types that can be uploaded, and how each becomes HTML. */
const FORMATS = {
  ".docx": {
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    toHtml: wordToHtml,
  },
  ".md": { mimeType: "text/markdown", toHtml: (bytes: Uint8Array) => markdownToHtml(readText(bytes)) },
  ".txt": { mimeType: "text/plain", toHtml: (bytes: Uint8Array) => plainTextToHtml(readText(bytes)) },
} satisfies Record<(typeof SUPPORTED_IMPORT_EXTENSIONS)[number], unknown>;

export async function parseUploadedFile(file: File): Promise<ImportedDocument> {
  const filename = file.name.trim();
  const extension = /\.[^.]+$/.exec(filename)?.[0].toLowerCase();
  const format = FORMATS[extension as keyof typeof FORMATS];
  if (!format) {
    const types = SUPPORTED_IMPORT_EXTENSIONS.join(", ");
    throw new UserFacingError(`${extension ?? "This"} isn’t a file type we can open. These are: ${types}.`);
  }
  if (file.size === 0) throw new UserFacingError("This file is empty.");
  if (file.size > MAX_IMPORT_BYTES) throw new UserFacingError("This file is larger than 5 MB.", 413);

  const contentHtml = sanitizeHtml(format.toHtml(new Uint8Array(await file.arrayBuffer())));
  if (!htmlToPlainText(contentHtml)) {
    throw new UserFacingError("There’s no text in this file. Pictures can’t be brought over.");
  }
  return {
    title: titleFor(filename, contentHtml),
    contentHtml,
    filename,
    mimeType: file.type || format.mimeType,
  };
}

/** The first big heading, if there is one. Otherwise the file's name. */
function titleFor(filename: string, html: string): string {
  const heading = /<h1>(.*?)<\/h1>/s.exec(html)?.[1] ?? "";
  const headingText = decodeHtmlEntities(heading.replace(/<[^>]+>/g, "")).trim();
  if (headingText.length >= 2 && headingText.length <= 120) return headingText;

  const name = filename.replace(/\.[^.]+$/, "").replace(/[\s_-]+/g, " ").trim();
  return name.slice(0, 120) || "Untitled Document";
}

/** Text files are UTF-8 nearly always. Notepad can also save UTF-16, and old Windows programs know neither of them. */
function readText(bytes: Uint8Array): string {
  const start = `${bytes[0]} ${bytes[1]}`;
  const encoding = start === "255 254" ? "utf-16le" : start === "254 255" ? "utf-16be" : "utf-8";
  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  if (text.includes("\u0000")) throw new UserFacingError("This isn’t a text file, even though its name says so.");
  return text;
}

function plainTextToHtml(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .trim()
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** Documents have no boxes to tick, so a to-do list keeps its state as a sign in the text. */
const markdown = new Marked({ gfm: true, renderer: { checkbox: ({ checked }) => (checked ? "☑" : "☐") } });

function markdownToHtml(text: string): string {
  return markdown.parse(text, { async: false });
}
