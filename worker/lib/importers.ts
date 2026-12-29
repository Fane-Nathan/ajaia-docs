import { unzipSync } from "fflate";
import { marked } from "marked";
import { MAX_IMPORT_BYTES, SUPPORTED_IMPORT_EXTENSIONS } from "../../shared/types";
import { decodeHtmlEntities, escapeHtml, sanitizeHtml } from "./sanitize";

const MAX_DECOMPRESSED_DOCX_BYTES = 20 * 1024 * 1024; // Zip-bomb safety cap

export class ImportValidationError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "ImportValidationError";
    this.status = status;
  }
}

export interface ImportedDocument {
  title: string;
  contentHtml: string;
  filename: string;
  mimeType: string;
}

function getExtension(filename: string): string {
  const clean = filename.trim();
  const dot = clean.lastIndexOf(".");
  return dot >= 0 ? clean.slice(dot).toLowerCase() : "";
}

function deriveTitle(filename: string, html: string): string {
  const h1Match = /<h1>([\s\S]*?)<\/h1>/i.exec(html);
  if (h1Match) {
    const headingText = decodeHtmlEntities(h1Match[1].replace(/<[^>]+>/g, "")).trim();
    if (headingText.length >= 2 && headingText.length <= 120) {
      return headingText;
    }
  }
  const base = filename
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base.slice(0, 120) || "Imported Document";
}

function convertPlainTextToHtml(raw: string): string {
  const normalized = raw.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return "<p></p>";
  const blocks = normalized.split(/\n{2,}/);
  const html = blocks
    .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
    .join("");
  return sanitizeHtml(html);
}

function convertMarkdownToHtml(raw: string): string {
  const parsed = marked.parse(raw, { async: false, gfm: true, breaks: false }) as string;
  return sanitizeHtml(parsed);
}

function parseOrderedNumIds(numberingXml: string | null): Set<string> {
  const ordered = new Set<string>();
  if (!numberingXml) return ordered;

  const abstractOrdered = new Set<string>();
  for (const m of numberingXml.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)) {
    const abstractId = m[1];
    const body = m[2];
    const fmt = /<w:numFmt\b[^>]*w:val="([^"]+)"/i.exec(body)?.[1]?.toLowerCase();
    if (fmt && fmt !== "bullet") {
      abstractOrdered.add(abstractId);
    }
  }

  for (const m of numberingXml.matchAll(/<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)) {
    const numId = m[1];
    const abstractRef = /<w:abstractNumId\b[^>]*w:val="(\d+)"/.exec(m[2])?.[1];
    if (abstractRef && abstractOrdered.has(abstractRef)) {
      ordered.add(numId);
    }
  }
  return ordered;
}

function isEnabledProp(rPr: string, tagName: string): boolean {
  const regex = new RegExp(`<w:${tagName}\\b([^>]*)/?>`, "i");
  const match = regex.exec(rPr);
  if (!match) return false;
  const attrs = match[1] || "";
  if (/w:val="(?:false|0|none)"/i.test(attrs)) return false;
  return true;
}

function convertRunXmlToHtml(runXml: string): string {
  const rPr = /<w:rPr\b[^>]*>([\s\S]*?)<\/w:rPr>/.exec(runXml)?.[1] ?? "";
  const bold = isEnabledProp(rPr, "b");
  const italic = isEnabledProp(rPr, "i");
  const underline = isEnabledProp(rPr, "u");
  const strike = isEnabledProp(rPr, "strike");

  let content = "";
  const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:br\b[^>]*\/>|<w:tab\b[^>]*\/>/g;
  for (const tok of runXml.matchAll(tokenRegex)) {
    if (tok[1] !== undefined) {
      content += escapeHtml(decodeHtmlEntities(tok[1]));
    } else if (tok[0].startsWith("<w:br")) {
      content += "<br>";
    } else if (tok[0].startsWith("<w:tab")) {
      content += " ";
    }
  }

  if (!content) return "";
  let wrapped = content;
  if (bold) wrapped = `<strong>${wrapped}</strong>`;
  if (italic) wrapped = `<em>${wrapped}</em>`;
  if (underline) wrapped = `<u>${wrapped}</u>`;
  if (strike) wrapped = `<s>${wrapped}</s>`;
  return wrapped;
}

/**
 * Pure-JS OOXML (.docx) importer using fflate. Extracts headings, paragraphs,
 * inline formatting (bold, italic, underline, strike), and bulleted/numbered lists
 * with zero Node fs dependencies so it runs natively on Cloudflare Workers.
 */
export function convertDocxBytesToHtml(bytes: Uint8Array): string {
  // Check ZIP local file header magic bytes: PK\x03\x04
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) {
    throw new ImportValidationError("The uploaded .docx file is not a valid Word document archive.");
  }

  let unzipped: Record<string, Uint8Array>;
  try {
    let totalSize = 0;
    unzipped = unzipSync(bytes, {
      filter(file) {
        if (file.name !== "word/document.xml" && file.name !== "word/numbering.xml") {
          return false;
        }
        totalSize += file.originalSize;
        if (totalSize > MAX_DECOMPRESSED_DOCX_BYTES) {
          throw new ImportValidationError("The .docx archive expands beyond the allowed safety limit.");
        }
        return true;
      },
    });
  } catch (err) {
    if (err instanceof ImportValidationError) throw err;
    throw new ImportValidationError("Could not read .docx archive. Ensure the file is not corrupted or password-protected.");
  }

  const docBytes = unzipped["word/document.xml"];
  if (!docBytes) {
    throw new ImportValidationError("Invalid .docx file: missing word/document.xml.");
  }

  const decoder = new TextDecoder("utf-8");
  const documentXml = decoder.decode(docBytes);
  const numberingXml = unzipped["word/numbering.xml"] ? decoder.decode(unzipped["word/numbering.xml"]) : null;
  const orderedNumIds = parseOrderedNumIds(numberingXml);

  const output: string[] = [];
  let activeList: "ul" | "ol" | null = null;

  const closeList = () => {
    if (activeList) {
      output.push(`</${activeList}>`);
      activeList = null;
    }
  };

  for (const paraMatch of documentXml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const pBody = paraMatch[1];
    const pPr = /<w:pPr\b[^>]*>([\s\S]*?)<\/w:pPr>/.exec(pBody)?.[1] ?? "";
    const styleVal = /<w:pStyle\b[^>]*w:val="([^"]+)"/i.exec(pPr)?.[1] ?? "";
    const numId = /<w:numPr\b[\s\S]*?<w:numId\b[^>]*w:val="(\d+)"/i.exec(pPr)?.[1] ?? null;

    let innerHtml = "";
    for (const runMatch of pBody.matchAll(/<w:r\b[^>]*>[\s\S]*?<\/w:r>/g)) {
      innerHtml += convertRunXmlToHtml(runMatch[0]);
    }

    const stripped = innerHtml.replace(/<[^>]+>/g, "").trim();
    if (!stripped) {
      continue;
    }

    if (numId) {
      const listTag: "ul" | "ol" = orderedNumIds.has(numId) ? "ol" : "ul";
      if (activeList !== listTag) {
        closeList();
        output.push(`<${listTag}>`);
        activeList = listTag;
      }
      output.push(`<li><p>${innerHtml}</p></li>`);
      continue;
    }

    closeList();
    const normStyle = styleVal.toLowerCase();
    if (normStyle === "heading1" || normStyle === "title" || normStyle === "1") {
      output.push(`<h1>${innerHtml}</h1>`);
    } else if (normStyle === "heading2" || normStyle === "subtitle" || normStyle === "2") {
      output.push(`<h2>${innerHtml}</h2>`);
    } else if (normStyle === "heading3" || normStyle === "3") {
      output.push(`<h3>${innerHtml}</h3>`);
    } else if (normStyle.includes("quote")) {
      output.push(`<blockquote><p>${innerHtml}</p></blockquote>`);
    } else {
      output.push(`<p>${innerHtml}</p>`);
    }
  }

  closeList();
  return sanitizeHtml(output.join("") || "<p></p>");
}

export async function parseUploadedFile(file: File): Promise<ImportedDocument> {
  const filename = (file.name || "").trim();
  if (!filename) {
    throw new ImportValidationError("Uploaded file must have a valid filename.");
  }

  const ext = getExtension(filename);
  if (!SUPPORTED_IMPORT_EXTENSIONS.includes(ext as (typeof SUPPORTED_IMPORT_EXTENSIONS)[number])) {
    throw new ImportValidationError(
      `Unsupported file type "${ext || "unknown"}". Supported formats: ${SUPPORTED_IMPORT_EXTENSIONS.join(", ")}.`,
    );
  }

  if (file.size <= 0) {
    throw new ImportValidationError("Uploaded file is empty.");
  }

  if (file.size > MAX_IMPORT_BYTES) {
    throw new ImportValidationError(`File exceeds the 5 MB upload limit (${(file.size / (1024 * 1024)).toFixed(1)} MB).`, 413);
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let contentHtml: string;

  if (ext === ".docx") {
    contentHtml = convertDocxBytesToHtml(bytes);
  } else {
    const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    contentHtml = ext === ".md" ? convertMarkdownToHtml(text) : convertPlainTextToHtml(text);
  }

  return {
    title: deriveTitle(filename, contentHtml),
    contentHtml,
    filename,
    mimeType: file.type || (ext === ".docx"
      ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      : ext === ".md"
        ? "text/markdown"
        : "text/plain"),
  };
}
