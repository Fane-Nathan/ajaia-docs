/** The open document lives in the address bar, so refresh, the back button and copied links all lead back to it. */

export function documentPath(id: string): string {
  return `/d/${encodeURIComponent(id)}`;
}

export function documentIdFromPath(path: string): string | null {
  const id = /^\/d\/([^/]+)\/?$/.exec(path)?.[1];
  return id ? decodeURIComponent(id) : null;
}

export function showInAddressBar(id: string | null, how: "push" | "replace"): void {
  const path = id ? documentPath(id) : "/";
  if (path === window.location.pathname) return;
  window.history[how === "push" ? "pushState" : "replaceState"](null, "", path);
}
