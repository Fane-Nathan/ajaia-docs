import { describe, expect, it } from "vitest";
import { MAX_IMPORT_BYTES, type DocumentShare, type SharePermission } from "../shared/types";
import { whyNotUploadable } from "../src/lib/files";
import { dayLabel, describeAccess } from "../src/lib/format";
import { isLinkAddress, toLink } from "../src/lib/links";
import { documentIdFromPath, documentPath } from "../src/lib/route";

const sharedWith = (...people: [name: string, permission: SharePermission][]) =>
  people.map(([name, permission]) => ({ name, permission }) as DocumentShare);

describe("describeAccess: the sentence under every document title", () => {
  const owner = { name: "Felix Surjodinoto" };

  it("tells the owner exactly who else can get in", () => {
    expect(describeAccess({ access: "owner", owner, shares: [] })).toBe("Only you can open this.");
    expect(
      describeAccess({ access: "owner", owner, shares: sharedWith(["Maya Lin", "editor"], ["Alex Rivera", "viewer"]) }),
    ).toBe("You own this. Maya can edit, Alex can view.");
    expect(
      describeAccess({
        access: "owner",
        owner,
        shares: sharedWith(["Maya Lin", "viewer"], ["Alex Rivera", "viewer"], ["Jo Park", "viewer"]),
      }),
    ).toBe("You own this. Maya, Alex and Jo can view.");
  });

  it("tells guests whose document it is and what they may do", () => {
    const shares = sharedWith(["Maya Lin", "editor"]);
    expect(describeAccess({ access: "editor", owner, shares })).toBe("Felix owns this. You can edit it.");
    expect(describeAccess({ access: "viewer", owner, shares })).toBe(
      "Felix owns this. You can read it, but not change it.",
    );
  });
});

describe("links", () => {
  it("completes web and email addresses", () => {
    expect(toLink("example.com/page")).toBe("https://example.com/page");
    expect(toLink(" http://example.com ")).toBe("http://example.com/");
    expect(toLink("maya@ajaia.dev")).toBe("mailto:maya@ajaia.dev");
  });

  it("refuses scripts and anything that isn't an address", () => {
    for (const input of ["javascript:alert(1)", "data:text/html,x", "not a link", "localhost", ""]) {
      expect(toLink(input), input).toBeNull();
    }
  });

  it("doesn't mistake a file name for a website", () => {
    expect(isLinkAddress("README.md")).toBe(false);
    expect(isLinkAddress("https://ajaia.ai")).toBe(true);
    expect(isLinkAddress("www.ajaia.ai")).toBe(true);
  });
});

describe("whyNotUploadable", () => {
  it("accepts the supported formats, whatever their capitals", () => {
    for (const name of ["notes.md", "plan.DOCX", "todo.txt"]) {
      expect(whyNotUploadable({ name, size: 10 }), name).toBeNull();
    }
  });

  it("explains every refusal in words that help", () => {
    expect(whyNotUploadable({ name: "scan.pdf", size: 10 })).toContain("Use .docx, .md or .txt");
    expect(whyNotUploadable({ name: "old.doc", size: 10 })).toContain("Save it as .docx");
    expect(whyNotUploadable({ name: "empty.md", size: 0 })).toContain("is empty");
    expect(whyNotUploadable({ name: "huge.txt", size: MAX_IMPORT_BYTES + 1 })).toContain("larger than 5 MB");
  });
});

describe("document addresses", () => {
  it("read back the document they were made for", () => {
    expect(documentIdFromPath(documentPath("doc_1a/2b"))).toBe("doc_1a/2b");
    expect(documentIdFromPath("/")).toBeNull();
    expect(documentIdFromPath("/d/one/two")).toBeNull();
  });
});

describe("dayLabel", () => {
  it("counts calendar days, not 24-hour periods", () => {
    const justAfterMidnight = new Date(2026, 11, 29, 0, 5);
    expect(dayLabel(new Date(2026, 11, 29, 0, 1).toISOString(), justAfterMidnight)).toBe("Today");
    expect(dayLabel(new Date(2026, 11, 28, 23, 59).toISOString(), justAfterMidnight)).toBe("Yesterday");
    expect(dayLabel(new Date(2026, 11, 1, 12, 0).toISOString(), justAfterMidnight)).toBe("December 1");
  });
});
