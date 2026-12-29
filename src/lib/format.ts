import type { DocumentDetail, User } from "../../shared/types";

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function timeAgo(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hr ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function dayLabel(iso: string, now = new Date()): string {
  const day = new Date(iso);
  const midnight = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const daysAgo = Math.round((midnight(now) - midnight(day)) / 86_400_000);
  if (daysAgo === 0) return "Today";
  if (daysAgo === 1) return "Yesterday";
  return day.toLocaleDateString("en-US", { month: "long", day: "numeric" });
}

/** For the middle of a sentence: "today at 3:42 PM", "December 28 at 9:15 AM". */
export function dayAndTime(iso: string): string {
  const day = dayLabel(iso).replace(/^(Today|Yesterday)$/, (word) => word.toLowerCase());
  return `${day} at ${clock(iso)}`;
}

/** "Maya", "Maya and Alex", "Maya, Alex and Jo", then just a count. */
function people(names: string[]): string {
  const short = names.map(firstName);
  if (short.length > 3) return `${short.length} people`;
  if (short.length < 2) return short.join("");
  return `${short.slice(0, -1).join(", ")} and ${short.at(-1)}`;
}

/** Who can do what with a document, in one sentence. Shown on every document, so sharing is never a surprise. */
export function describeAccess(
  doc: Pick<DocumentDetail, "access" | "shares"> & { owner: Pick<User, "name"> },
): string {
  if (doc.access === "editor") return `${firstName(doc.owner.name)} owns this. You can edit it.`;
  if (doc.access === "viewer") return `${firstName(doc.owner.name)} owns this. You can read it, but not change it.`;
  if (doc.shares.length === 0) return "Only you can open this.";

  const named = (permission: "editor" | "viewer") =>
    people(doc.shares.filter((share) => share.permission === permission).map((share) => share.name));
  const editors = named("editor");
  const viewers = named("viewer");
  const grants = [editors && `${editors} can edit`, viewers && `${viewers} can view`].filter(Boolean);
  return `You own this. ${grants.join(", ")}.`;
}
