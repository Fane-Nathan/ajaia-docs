import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentDetail } from "../../shared/types";
import { api, isAccessError, messageOf } from "./api";

export type SaveState = "saved" | "unsaved" | "saving" | "failed";

interface Edits {
  title?: string;
  contentHtml?: string;
}

const TYPING_PAUSE_MS = 850;

/**
 * Saves a document shortly after typing stops.
 *
 * Text only leaves the queue once the server has confirmed it, so a failed save can be retried, and requests go
 * out one at a time, so an older save can never land on top of a newer one.
 */
export function useAutosave(onSaved: (doc: DocumentDetail) => void, onError: (message: string) => void) {
  const [state, setState] = useState<SaveState>("saved");
  const waiting = useRef<{ docId: string; edits: Edits } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const callbacks = useRef({ onSaved, onError });
  callbacks.current = { onSaved, onError };

  /** Saves now. With `version`, also keeps a named copy in History. Resolves to false if text is still unsaved. */
  const save = useCallback((version?: { docId: string; summary: string }): Promise<boolean> => {
    window.clearTimeout(timer.current);
    const attempt = queue.current.then(async () => {
      const job = waiting.current;
      const docId = job?.docId ?? version?.docId;
      if (!docId) return true;

      waiting.current = null;
      setState("saving");
      try {
        const saved = await api.updateDoc(docId, {
          ...job?.edits,
          ...(version && { createSnapshot: true, snapshotSummary: version.summary }),
        });
        callbacks.current.onSaved(saved);
        setState(waiting.current ? "unsaved" : "saved");
        return true;
      } catch (error) {
        callbacks.current.onError(messageOf(error));
        if (isAccessError(error)) {
          // Retrying can't help, and keeping the text queued would trap people on a document they can't save.
          setState("saved");
          return true;
        }
        // Anything typed while the request was running is newer, so it wins.
        const newer = waiting.current as { docId: string; edits: Edits } | null;
        if (job) waiting.current = { docId, edits: { ...job.edits, ...newer?.edits } };
        setState("failed");
        return false;
      }
    });
    queue.current = attempt;
    return attempt;
  }, []);

  const edit = useCallback(
    (docId: string, edits: Edits) => {
      waiting.current = { docId, edits: { ...waiting.current?.edits, ...edits } };
      setState("unsaved");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void save(), TYPING_PAUSE_MS);
    },
    [save],
  );

  useEffect(() => {
    // Save as soon as the tab is hidden or the connection is back, and warn before closing it if something still
    // hasn't gone through.
    const saveWaiting = () => {
      if (waiting.current) void save();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") saveWaiting();
    };
    const onLeave = (event: BeforeUnloadEvent) => {
      if (waiting.current) event.preventDefault();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", saveWaiting);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("online", saveWaiting);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [save]);

  return { state, edit, save };
}
