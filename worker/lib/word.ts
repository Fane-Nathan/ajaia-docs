import { unzipSync } from "fflate";
import { UserFacingError } from "./errors";
import { decodeHtmlEntities, escapeHtml } from "./sanitize";

/**
 * Reads a Word file (.docx): headings, bold, italic, underline, strikethrough, links, quotes, and lists with their
 * levels and numbers. Text in tables and text boxes stays, as ordinary paragraphs. Pictures are left out.
 *
 * A .docx file is a zip with XML inside. A Worker has no XML parser, but it doesn't take one: everything needed here
 * can be picked up by going through the tags once, from the first to the last.
 */
export function wordToHtml(bytes: Uint8Array): string {
  const file = unpack(bytes);
  const styles = readStyles(file.styles);
  const numberedLevels = readNumberedLevels(file.numbering);
  const links = readLinks(file.links);

  const blocks = new BlockWriter(numberedLevels);
  // Usually one at a time, but a text box is a paragraph inside another paragraph.
  const open: Paragraph[] = [];
  let ignored: { name: string; depth: number } | null = null;

  for (const tag of tagsIn(file.text)) {
    if (ignored) {
      if (tag.name === ignored.name && tag.opens !== tag.closes) ignored.depth += tag.opens ? 1 : -1;
      if (ignored.depth === 0) ignored = null;
      continue;
    }
    if (IGNORED.has(tag.name) && !tag.closes) {
      ignored = { name: tag.name, depth: 1 };
      continue;
    }
    if (tag.name === "w:p" && !tag.closes) {
      open.push({ html: "", run: null, linkOpen: false });
      continue;
    }

    const paragraph = open[open.length - 1];
    if (!paragraph) continue;
    const { run } = paragraph;
    const value = attribute(tag, "w:val");

    switch (tag.name) {
      case "w:p":
        if (tag.opens) break;
        open.pop();
        blocks.add(paragraph, familyOf(styles, paragraph.style));
        break;
      case "w:pStyle":
        paragraph.style = value;
        break;
      case "w:numId":
        paragraph.list = value;
        break;
      case "w:ilvl":
        paragraph.level = Number(value);
        break;

      case "w:hyperlink": {
        const address = links.get(attribute(tag, "r:id") ?? "");
        if (tag.opens && !tag.closes && address) {
          paragraph.html += `<a href="${escapeHtml(address)}">`;
          paragraph.linkOpen = true;
        } else if (tag.closes && paragraph.linkOpen) {
          paragraph.html += "</a>";
          paragraph.linkOpen = false;
        }
        break;
      }

      case "w:r":
        if (tag.opens) paragraph.run = { html: "", marks: new Set() };
        if (tag.closes && run) {
          // Word underlines every link. Links already look like links here, so that would be one line too many.
          if (paragraph.linkOpen) run.marks.delete("u");
          paragraph.html += MARKS.reduce((html, { mark }) => (run.marks.has(mark) ? `<${mark}>${html}</${mark}>` : html), run.html);
          paragraph.run = null;
        }
        break;
      case "w:rStyle":
        for (const style of familyOf(styles, value).reverse()) applyMarks(run?.marks, style.marks);
        break;
      case "w:t":
        if (run && !tag.opens) run.html += escapeHtml(decodeHtmlEntities(tag.textBefore));
        break;
      case "w:tab":
        if (run) run.html += "\u2003"; // An em space, the same as the Tab key gives in the editor.
        break;
      case "w:br":
      case "w:cr":
        if (run && !/w:type="(?:page|column)"/.test(tag.attributes)) run.html += "<br>";
        break;
      default:
        if (run) applyMarks(run.marks, markOf(tag));
    }
  }

  return blocks.finish();
}

/** Older copies of a text box, text that was deleted or moved away with "Track changes" on, and earlier formatting. */
const IGNORED = new Set(["mc:Fallback", "w:del", "w:moveFrom", "w:pPrChange", "w:rPrChange"]);

/** Character formatting, from the innermost to the outermost tag. */
const MARKS = [
  { word: "w:b", mark: "strong" },
  { word: "w:i", mark: "em" },
  { word: "w:u", mark: "u" },
  { word: "w:strike", mark: "s" },
] as const;
type Mark = (typeof MARKS)[number]["mark"];

interface Paragraph {
  html: string;
  /** The stretch of equally formatted text that is being read. */
  run: { html: string; marks: Set<Mark> } | null;
  linkOpen: boolean;
  style?: string;
  list?: string;
  level?: number;
}

interface Style {
  /** The built-in name in English, whatever language Word runs in. Its id isn't: "Überschrift1", "Titre1". */
  name: string;
  basedOn?: string;
  list?: string;
  marks: Partial<Record<Mark, boolean>>;
}

/** Puts paragraphs together to a document. Word only says "item, level 2"; HTML needs lists inside of lists. */
class BlockWriter {
  private html = "";
  private readonly openLists: { tag: "ul" | "ol"; list: string }[] = [];
  private readonly itemCount = new Map<string, number>();

  constructor(private readonly numberedLevels: Map<string, Set<number>>) {}

  add(paragraph: Paragraph, family: Style[]) {
    // Word cuts text into pieces wherever it was edited. Equal formatting side by side becomes one piece again.
    let content = paragraph.html;
    for (const { mark } of [...MARKS].reverse()) content = content.replaceAll(`</${mark}><${mark}>`, "");
    if (!content.replace(/<[^>]*>/g, "").trim()) return;

    const block = blockFor(family);
    const list = paragraph.list ?? family.find((style) => style.list)?.list;
    // "0" takes a paragraph out of the list that its style would put it in. A numbered heading is still a heading.
    if (block === "p" && list && list !== "0") {
      const levelInName = family.map((style) => /^list (?:bullet|number) ([2-5])$/.exec(style.name)?.[1]).find(Boolean);
      this.addItem(content, list, paragraph.level ?? Number(levelInName ?? 1) - 1);
      return;
    }
    this.closeLists();
    this.html += block === "blockquote" ? `<blockquote><p>${content}</p></blockquote>` : `<${block}>${content}</${block}>`;
  }

  private addItem(content: string, list: string, level: number) {
    const number = (this.itemCount.get(`${list}/${level}`) ?? 0) + 1;
    this.itemCount.set(`${list}/${level}`, number);
    for (let deeper = level + 1; deeper < 9; deeper++) this.itemCount.delete(`${list}/${deeper}`);

    const tag = this.numberedLevels.get(list)?.has(level) ? "ol" : "ul";
    const depth = Math.min(level, this.openLists.length);
    this.closeLists(depth + 1);
    const current = this.openLists[depth];
    if (current && (current.tag !== tag || (tag === "ol" && current.list !== list))) this.closeLists(depth);

    if (this.openLists[depth]) {
      this.html += "</li><li>";
    } else {
      this.openLists.push({ tag, list });
      // A numbered list can go on after a paragraph in between.
      this.html += tag === "ol" && number > 1 ? `<ol start="${number}"><li>` : `<${tag}><li>`;
    }
    this.html += `<p>${content}</p>`;
  }

  private closeLists(keep = 0) {
    for (const { tag } of this.openLists.splice(keep).reverse()) this.html += `</li></${tag}>`;
  }

  finish(): string {
    this.closeLists();
    return this.html.replaceAll("</blockquote><blockquote>", "");
  }
}

function blockFor(family: Style[]): "h1" | "h2" | "h3" | "blockquote" | "p" {
  for (const { name } of family) {
    const heading = /^heading ?([1-9])$/.exec(name)?.[1];
    if (heading === "1" || name === "title") return "h1";
    if (heading === "2" || name === "subtitle") return "h2";
    if (heading) return "h3";
    if (name.includes("quote")) return "blockquote";
  }
  return "p";
}

/** A style and everything it's based on, closest first. It stops at some point, in case they go in circles. */
function familyOf(styles: Map<string, Style>, id: string | undefined): Style[] {
  const family: Style[] = [];
  for (let next = id; next && family.length < 10; ) {
    // Small programs that write Word files often leave the list of styles out. Then the id says enough: "Heading1".
    const style: Style = styles.get(next) ?? { name: next.toLowerCase(), marks: {} };
    family.push(style);
    next = style.basedOn;
  }
  return family;
}

function readStyles(xml: string): Map<string, Style> {
  const styles = new Map<string, Style>();
  let style: Style = { name: "", marks: {} };
  for (const tag of tagsIn(xml)) {
    if (!tag.opens) continue;
    const value = attribute(tag, "w:val");
    if (tag.name === "w:style") {
      style = { name: "", marks: {} };
      styles.set(attribute(tag, "w:styleId") ?? "", style);
    } else if (tag.name === "w:name") style.name = (value ?? "").toLowerCase();
    else if (tag.name === "w:basedOn") style.basedOn = value;
    else if (tag.name === "w:numId") style.list = value;
    else Object.assign(style.marks, markOf(tag));
  }
  return styles;
}

/** For every list, the levels that have numbers or letters. All others have bullets. */
function readNumberedLevels(xml: string): Map<string, Set<number>> {
  const templates = new Map<string, Set<number>>();
  const lists = new Map<string, Set<number>>();
  let levels = new Set<number>();
  let list = "";
  let level = 0;
  for (const tag of tagsIn(xml)) {
    if (!tag.opens) continue;
    const value = attribute(tag, "w:val") ?? "";
    if (tag.name === "w:abstractNum") {
      levels = new Set();
      templates.set(attribute(tag, "w:abstractNumId") ?? "", levels);
    } else if (tag.name === "w:num") {
      list = attribute(tag, "w:numId") ?? "";
    } else if (tag.name === "w:abstractNumId") {
      levels = new Set(templates.get(value)); // A copy, because one list can differ from its template.
      lists.set(list, levels);
    } else if (tag.name === "w:lvl") {
      level = Number(attribute(tag, "w:ilvl"));
    } else if (tag.name === "w:numFmt") {
      if (value === "bullet" || value === "none") levels.delete(level);
      else levels.add(level);
    }
  }
  return lists;
}

/** The addresses that links point to. The text only has a number for each. */
function readLinks(xml: string): Map<string, string> {
  const links = new Map<string, string>();
  for (const tag of tagsIn(xml)) {
    if (tag.name !== "Relationship" || attribute(tag, "TargetMode") !== "External") continue;
    links.set(attribute(tag, "Id") ?? "", attribute(tag, "Target") ?? "");
  }
  return links;
}

function markOf(tag: Tag): Partial<Record<Mark, boolean>> {
  const mark = MARKS.find(({ word }) => word === tag.name)?.mark;
  return mark ? { [mark]: !/w:val="(?:false|0|off|none)"/i.test(tag.attributes) } : {};
}

function applyMarks(marks: Set<Mark> | undefined, changes: Partial<Record<Mark, boolean>>) {
  for (const { mark } of MARKS) {
    if (changes[mark]) marks?.add(mark);
    else if (changes[mark] === false) marks?.delete(mark);
  }
}

interface Tag {
  name: string;
  attributes: string;
  textBefore: string;
  /** Both are true for a tag like `<w:br/>`. */
  opens: boolean;
  closes: boolean;
}

function* tagsIn(xml: string): Generator<Tag> {
  let position = 0;
  for (const match of xml.matchAll(/<(\/?)([\w:]+)(?=[\s/>])([^<>]*?)(\/?)>/g)) {
    const [whole, slash, name, attributes, slashAtEnd] = match;
    const textBefore = xml.slice(position, match.index);
    position = match.index + whole.length;
    yield { name, attributes, textBefore, opens: !slash, closes: Boolean(slash || slashAtEnd) };
  }
}

function attribute(tag: Tag, name: string): string | undefined {
  const start = tag.attributes.indexOf(` ${name}="`);
  if (start < 0) return undefined;
  const from = start + name.length + 3;
  const to = tag.attributes.indexOf('"', from);
  return to < 0 ? undefined : decodeHtmlEntities(tag.attributes.slice(from, to));
}

/** No real document is bigger than this. It stops small files that unpack to gigabytes. */
const MAX_UNPACKED_BYTES = 20 * 1024 * 1024;

const PARTS = {
  text: "word/document.xml",
  styles: "word/styles.xml",
  numbering: "word/numbering.xml",
  links: "word/_rels/document.xml.rels",
};

function unpack(bytes: Uint8Array): Record<keyof typeof PARTS, string> {
  let size = 0;
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: ({ name, originalSize }) => {
        if (!Object.values(PARTS).includes(name)) return false;
        size += originalSize;
        return size <= MAX_UNPACKED_BYTES;
      },
    });
  } catch {
    throw new UserFacingError("This Word file can’t be opened. It may be damaged or have a password.");
  }
  if (size > MAX_UNPACKED_BYTES) throw new UserFacingError("There’s too much in this Word file to open it here.", 413);
  if (!files[PARTS.text]) throw new UserFacingError("This isn’t a Word file, even though its name ends in .docx.");

  const read = (part: string) => (files[part] ? new TextDecoder().decode(files[part]) : "");
  return {
    text: read(PARTS.text),
    styles: read(PARTS.styles),
    numbering: read(PARTS.numbering),
    links: read(PARTS.links),
  };
}
