import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentsListResponse } from "../../shared/types";
import { api, ApiError } from "./api";

const REFRESH_MS = 10_000;
const TYPING_PAUSE_MS = 200;

/**
 * The documents this account can open, and the ones matching a search.
 *
 * They refresh by themselves while the page is visible, so a document someone shares shows up without a reload.
 */
export function useDocumentLists(search: string, onSignedOut: () => void) {
  const [all, setAll] = useState<DocumentsListResponse | null>(null);
  const [matches, setMatches] = useState<DocumentsListResponse | null>(null);
  const query = search.trim();

  const newestRequest = useRef(0);
  const latest = useRef({ query, onSignedOut });
  latest.current = { query, onSignedOut };

  const refresh = useCallback(async () => {
    const request = ++newestRequest.current;
    const asked = latest.current.query;
    const [everything, found] = await Promise.all([api.listDocs(), asked ? api.listDocs(asked) : null]);
    // Answers can arrive out of order. An older one must not undo a newer one.
    if (request === newestRequest.current) {
      setAll(everything);
      setMatches(found);
    }
    return everything;
  }, []);

  /** For refreshes nobody asked for: a brief network failure isn't worth a message, because the next one catches up. */
  const refreshQuietly = useCallback(() => {
    refresh().catch((error) => {
      if (error instanceof ApiError && error.status === 401) latest.current.onSignedOut();
    });
  }, [refresh]);

  useEffect(() => {
    if (!query) return;
    const timer = window.setTimeout(refreshQuietly, TYPING_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [query, refreshQuietly]);

  useEffect(() => {
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") refreshQuietly();
    };
    const timer = window.setInterval(refreshIfVisible, REFRESH_MS);
    window.addEventListener("focus", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refreshIfVisible);
    };
  }, [refreshQuietly]);

  return { all, shown: query && matches ? matches : all, refresh };
}
