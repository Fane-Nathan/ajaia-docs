/**
 * Turns HTML from outside (the editor, an upload, any API client) into HTML that is safe to store, and reads text
 * out of it. Everything here works on strings, because a Cloudflare Worker has no DOM.
 */

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "code",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "ul",
  "ol",
  "li",
  "blockquote",
  "hr",
  "a",
  "span",
]);

const VOID_TAGS = new Set(["br", "hr"]);

/** What's inside these isn't text that somebody wrote, so it goes away together with the tag. */
const DROPPED_WITH_CONTENT = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "svg",
  "math",
  "noscript",
  "template",
]);

/** The start of a comment, or one whole tag. Quoted attribute values may contain ">". */
const MARKUP = /<!--|<(\/?)([a-z][a-z0-9-]*)((?:[^<>"']|"[^"<]*"|'[^'<]*')*)>/gi;

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function decodeHtmlEntities(input: string): string {
  const character = (code: number) => (code <= 0x10ffff ? String.fromCodePoint(code) : "");
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => character(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal) => character(Number.parseInt(decimal, 10)))
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

/** The address of a link, ready to write into an attribute. Null unless it's a web or email address. */
function safeHref(attributes: string): string | null {
  const match = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(attributes);
  // Decoded first, because it's encoded again below. Otherwise every save would add another "amp;" to each "&".
  const address = decodeHtmlEntities(match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
  const withoutTricks = address.replace(/[\u0000-\u001f\u007f\s]+/g, "");
  return /^(https?:|mailto:)/i.test(withoutTricks) ? escapeHtml(address) : null;
}

function writeTag(tag: string, closing: boolean, attributes: string): string {
  if (!ALLOWED_TAGS.has(tag)) return "";
  if (VOID_TAGS.has(tag)) return closing ? "" : `<${tag}>`;
  if (closing) return `</${tag}>`;
  const firstNumber = tag === "ol" ? Number(/\bstart\s*=\s*["']?(\d{1,9})/i.exec(attributes)?.[1] ?? 1) : 1;
  if (firstNumber !== 1) return `<ol start="${firstNumber}">`;
  const href = tag === "a" ? safeHref(attributes) : null;
  return href ? `<a href="${href}" rel="noopener noreferrer" target="_blank">` : `<${tag}>`;
}

/**
 * Keeps the formatting a document can have, and nothing else.
 *
 * It reads from left to right once and writes every tag itself, instead of cutting the bad parts out of the input.
 * What's left after cutting can join up into something new: removing `<x>` from `<<x>img onerror=…>` makes a working
 * image tag. Here, any "<" that isn't part of a tag written by `writeTag` is escaped, so that can't happen.
 */
export function sanitizeHtml(dirty: string): string {
  if (!dirty || typeof dirty !== "string") return "<p></p>";

  const html = dirty.replace(/\u0000/g, "");
  const markup = new RegExp(MARKUP);
  const neverClosed = new Set<string>();
  let clean = "";
  let position = 0;

  /** Moves past the next match of a pattern. Without one, stays put and never searches for that pattern again. */
  const skipPast = (pattern: string) => {
    if (neverClosed.has(pattern)) return;
    const end = new RegExp(pattern, "gi");
    end.lastIndex = position;
    if (end.test(html)) position = end.lastIndex;
    else neverClosed.add(pattern);
  };

  for (let match = markup.exec(html); match; match = markup.exec(html)) {
    clean += escapeAngles(html.slice(position, match.index));
    position = markup.lastIndex;

    const [whole, slash, name = "", attributes = ""] = match;
    const tag = name.toLowerCase();
    if (whole === "<!--") skipPast("-->");
    else if (DROPPED_WITH_CONTENT.has(tag) && !slash) skipPast(`</${tag}\\b[^<>]*>`);
    else clean += writeTag(tag, slash === "/", attributes);

    markup.lastIndex = position;
  }
  clean += escapeAngles(html.slice(position));

  return clean.trim() || "<p></p>";
}

/** For text that is already HTML, so its "&" may well be part of an entity and has to stay. */
function escapeAngles(text: string): string {
  return text.replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function htmlToPlainText(html: string): string {
  if (!html) return "";
  const withBreaks = html
    .replace(/<(?:br|hr)\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|h1|h2|h3|h4|li|blockquote|pre)>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return decodeHtmlEntities(withBreaks)
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function countWords(plainText: string): number {
  const trimmed = plainText.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function makeExcerpt(plainText: string, maxLength = 140): string {
  const compact = plainText.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLength) return compact;
  return `${compact.slice(0, maxLength - 1).trimEnd()}…`;
}
