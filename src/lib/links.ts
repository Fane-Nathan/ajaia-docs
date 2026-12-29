const EMAIL = /^[^\s@/:]+@[^\s@/:]+\.[^\s@/:]+$/;

/**
 * Web and email addresses only, which is also all the server keeps.
 *
 * The address has to look deliberate. ".md" is a real top-level domain, so without this rule, typing or pasting
 * "README.md" would turn it into a link to somebody's website.
 */
export function isLinkAddress(text: string): boolean {
  return /^(https?:\/\/|mailto:|www\.)/i.test(text) || EMAIL.test(text);
}

/** Turns what someone typed in the link field into an address, or null if it can't be one. */
export function toLink(input: string): string | null {
  const text = input.trim();
  if (EMAIL.test(text)) return `mailto:${text}`;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    if (url.protocol === "mailto:") return url.href;
    return /^https?:$/.test(url.protocol) && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}
