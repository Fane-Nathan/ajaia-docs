import { decodeHtmlEntities, sanitizeHtml } from "./sanitize";

/**
 * Writes a document as Markdown, in a way that brings the same document back when the file is uploaded again.
 *
 * The HTML becomes a small tree first. Lists inside lists can't be converted by searching and replacing in text.
 */
export function htmlToMarkdown(html: string, title?: string): string {
  const markdown = writeBlocks(parse(sanitizeHtml(html)));
  return title && !markdown.startsWith("# ") ? `# ${title.trim()}\n\n${markdown}\n` : `${markdown}\n`;
}

interface Element {
  tag: string;
  href?: string;
  /** The first number of a numbered list. */
  start?: number;
  children: Node[];
}
type Node = string | Element;

const BLOCKS = new Set(["p", "h1", "h2", "h3", "h4", "ul", "ol", "li", "blockquote", "pre", "hr"]);

/** Reads HTML that comes out of `sanitizeHtml`, so there is only a handful of tags to expect. */
function parse(html: string): Node[] {
  const root: Element = { tag: "document", children: [] };
  const open = [root];
  const pieces = /<(\/?)([a-z0-9]+)(?: href="([^"]*)"| start="(\d+)")?[^>]*>|([^<]+)/g;
  for (const [, closing, tag, href, start, text] of html.matchAll(pieces)) {
    const parent = open[open.length - 1];
    if (text !== undefined) {
      parent.children.push(decodeHtmlEntities(text));
    } else if (closing) {
      const opened = open.map((element) => element.tag).lastIndexOf(tag);
      if (opened > 0) open.length = opened;
    } else {
      const element: Element = { tag, href: href && decodeHtmlEntities(href), start: Number(start ?? 1), children: [] };
      parent.children.push(element);
      if (tag !== "br" && tag !== "hr") open.push(element);
    }
  }
  return root.children;
}

/** Paragraphs, headings, lists and so on, with an empty line between them. */
function writeBlocks(nodes: Node[], insideListItem = false): string {
  let markdown = "";
  let loose: Node[] = [];

  const add = (block: string, isList = false) => {
    if (!block) return;
    // A list that belongs to the item above it sits right under that item's text.
    const gap = !markdown ? "" : insideListItem && isList ? "\n" : "\n\n";
    markdown += gap + block;
  };
  const addLooseText = () => {
    add(escapeLineStarts(writeInline(loose).trim()));
    loose = [];
  };

  for (const node of nodes) {
    if (typeof node === "string" || !BLOCKS.has(node.tag)) {
      loose.push(node);
      continue;
    }
    addLooseText();
    add(writeBlock(node), node.tag === "ul" || node.tag === "ol");
  }
  addLooseText();
  return markdown;
}

function writeBlock(element: Element): string {
  switch (element.tag) {
    case "h1":
    case "h2":
    case "h3":
    case "h4":
      return `${"#".repeat(Number(element.tag[1]))} ${writeInline(element.children).replace(/\s*\n/g, " ").trim()}`;
    case "ul":
    case "ol":
      return writeList(element);
    case "blockquote":
      return writeBlocks(element.children).replace(/^/gm, "> ").replace(/ +$/gm, "");
    case "pre":
      return fence(plainText(element).replace(/\n$/, ""), 3, "\n");
    case "hr":
      return "---";
    default:
      return writeBlocks(element.children);
  }
}

function writeList(list: Element): string {
  return list.children
    .filter((child): child is Element => typeof child !== "string")
    .map((item, index) => {
      const marker = list.tag === "ol" ? `${(list.start ?? 1) + index}. ` : "- ";
      // Everything after the first line lines up with the text, or Markdown wouldn't count it as part of the item.
      return marker + writeBlocks(item.children, true).replace(/\n(?!\n)/g, `\n${" ".repeat(marker.length)}`);
    })
    .join("\n");
}

function writeInline(nodes: Node[]): string {
  return nodes
    .map((node) => {
      if (typeof node === "string") return escapeMarkdown(node);
      switch (node.tag) {
        case "br":
          return "  \n";
        case "strong":
        case "b":
          return surround("**", writeInline(node.children));
        case "em":
        case "i":
          return surround("*", writeInline(node.children));
        case "s":
        case "del":
          return surround("~~", writeInline(node.children));
        case "u":
          // Markdown has no underline of its own, but it allows this.
          return `<u>${writeInline(node.children)}</u>`;
        case "code":
          return fence(plainText(node), 1, "");
        case "a":
          return node.href ? `[${writeInline(node.children)}](${node.href})` : writeInline(node.children);
        default:
          return writeInline(node.children);
      }
    })
    .join("");
}

/** `** bold **` isn't bold in Markdown, so spaces at the ends move outside the marks. */
function surround(mark: string, text: string): string {
  return text.replace(/^(\s*)([\s\S]*?)(\s*)$/, (_, before, body, after) =>
    body ? before + mark + body + mark + after : before + after,
  );
}

/** Code, between more backticks than it contains itself. */
function fence(code: string, atLeast: number, separator: string): string {
  const longest = Math.max(0, ...Array.from(code.matchAll(/`+/g), (run) => run[0].length));
  const marks = "`".repeat(Math.max(atLeast, longest + 1));
  const gap = separator || (/^`|`$/.test(code) ? " " : "");
  return marks + gap + code + gap + marks;
}

function plainText(node: Node): string {
  return typeof node === "string" ? node : node.children.map(plainText).join("");
}

/** Characters that would turn into formatting, but only where they really would. "2 * 3" and "snake_case" stay as is. */
const LOOKS_LIKE_MARKUP =
  /\\(?=[!-/:-@[-`{-~]|$)|[`[]|\*(?=\S|$)|(?<=\S)\*|(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])|~(?=~)|<(?=[a-z/!?]|$)|&(?=#?\w+;)/giu;

function escapeMarkdown(text: string): string {
  return text.replace(LOOKS_LIKE_MARKUP, "\\$&");
}

/** Text that happens to start like a heading, a quote, a list or a line across the page. */
function escapeLineStarts(text: string): string {
  return text.replace(/^(\s*)(#{1,6}(?=\s|$)|[-+*](?=\s|$)|>|[-=]{2,}(?=\s*$))/gm, "$1\\$2").replace(/^(\s*\d{1,9})([.)])(?=\s|$)/gm, "$1\\$2");
}
