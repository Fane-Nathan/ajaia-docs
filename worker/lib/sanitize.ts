/**
 * Strict server-side HTML allowlist sanitizer, plain-text extractor, and
 * Markdown exporter designed for Cloudflare Workers (zero DOM dependency).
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

const STRIP_WITH_CONTENT = /<(script|style|iframe|object|embed|svg|math|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi;
const STRIP_COMMENTS = /<!--[\s\S]*?-->/g;

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = Number.parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = Number.parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : "";
    })
    .replace(/&nbsp;/gi, " ")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&amp;/gi, "&");
}

function extractSafeHref(rawAttrs: string): string | null {
  const match = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(rawAttrs);
  const rawUrl = (match?.[1] ?? match?.[2] ?? match?.[3] ?? "").trim();
  if (!rawUrl) return null;
  const decoded = decodeHtmlEntities(rawUrl).replace(/[\u0000-\u001f\u007f\s]+/g, "");
  if (/^(https?:|mailto:)/i.test(decoded)) {
    return escapeHtml(rawUrl);
  }
  return null;
}

/**
 * Sanitizes rich-text HTML down to a strict tag allowlist suitable for
 * Tiptap / ProseMirror storage and rendering.
 */
export function sanitizeHtml(dirty: string): string {
  if (!dirty || typeof dirty !== "string") return "<p></p>";

  let html = dirty
    .replace(/\u0000/g, "")
    .replace(STRIP_COMMENTS, "")
    .replace(STRIP_WITH_CONTENT, "");

  // Normalize bare tags and strip anything outside our strict allowlist.
  html = html.replace(/<\s*(\/?)\s*([a-z0-9-]+)([^>]*)>/gi, (full, slash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      return "";
    }
    const isClosing = slash === "/";
    if (isClosing) {
      return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
    }
    if (VOID_TAGS.has(tag)) {
      return `<${tag}>`;
    }
    if (tag === "a") {
      const safeHref = extractSafeHref(rawAttrs);
      return safeHref
        ? `<a href="${safeHref}" rel="noopener noreferrer" target="_blank">`
        : "<a>";
    }
    return `<${tag}>`;
  });

  const trimmed = html.trim();
  return trimmed.length > 0 ? trimmed : "<p></p>";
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

/**
 * Converts our sanitized rich HTML into clean, readable Markdown for export.
 */
export function htmlToMarkdown(html: string, title?: string): string {
  const clean = sanitizeHtml(html);

  const inline = (fragment: string): string => {
    let s = fragment
      .replace(/<br\s*\/?>/gi, "  \n")
      .replace(/<(strong|b)>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `**${inline(inner)}**`)
      .replace(/<(em|i)>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `*${inline(inner)}*`)
      .replace(/<u>([\s\S]*?)<\/u>/gi, (_, inner) => `<u>${inline(inner)}</u>`)
      .replace(/<(s|del)>([\s\S]*?)<\/\1>/gi, (_, __, inner) => `~~${inline(inner)}~~`)
      .replace(/<code>([\s\S]*?)<\/code>/gi, (_, inner) => `\`${decodeHtmlEntities(inner.replace(/<[^>]+>/g, ""))}\``)
      .replace(/<a\s+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, inner) => `[${inline(inner)}](${href})`)
      .replace(/<[^>]+>/g, "");
    return decodeHtmlEntities(s);
  };

  let md = clean
    .replace(/<pre><code>([\s\S]*?)<\/code><\/pre>/gi, (_, inner) => `\n\`\`\`\n${decodeHtmlEntities(inner)}\n\`\`\`\n\n`)
    .replace(/<h1>([\s\S]*?)<\/h1>/gi, (_, inner) => `# ${inline(inner).trim()}\n\n`)
    .replace(/<h2>([\s\S]*?)<\/h2>/gi, (_, inner) => `## ${inline(inner).trim()}\n\n`)
    .replace(/<h3>([\s\S]*?)<\/h3>/gi, (_, inner) => `### ${inline(inner).trim()}\n\n`)
    .replace(/<h4>([\s\S]*?)<\/h4>/gi, (_, inner) => `#### ${inline(inner).trim()}\n\n`)
    .replace(/<blockquote>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
      const text = inline(inner.replace(/<\/?p>/gi, "\n")).trim();
      return (
        text
          .split("\n")
          .map((line) => `> ${line}`)
          .join("\n") + "\n\n"
      );
    })
    .replace(/<hr\s*\/?>/gi, "---\n\n")
    .replace(/<ul>([\s\S]*?)<\/ul>/gi, (_, inner) => {
      const items = [...inner.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map(
        (m) => `- ${inline(m[1].replace(/<\/?p>/gi, "")).trim()}`,
      );
      return items.join("\n") + "\n\n";
    })
    .replace(/<ol>([\s\S]*?)<\/ol>/gi, (_, inner) => {
      const items = [...inner.matchAll(/<li>([\s\S]*?)<\/li>/gi)].map(
        (m, idx) => `${idx + 1}. ${inline(m[1].replace(/<\/?p>/gi, "")).trim()}`,
      );
      return items.join("\n") + "\n\n";
    })
    .replace(/<p>([\s\S]*?)<\/p>/gi, (_, inner) => {
      const text = inline(inner).trim();
      return text ? `${text}\n\n` : "";
    });

  md = inline(md).replace(/\n{3,}/g, "\n\n").trim();

  if (title && !md.startsWith("# ")) {
    return `# ${title.trim()}\n\n${md}\n`;
  }
  return `${md}\n`;
}
