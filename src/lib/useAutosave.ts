import { useCallback, useEffect, useRef, useState } from "react";
import type { ConflictChoice, DocumentDetail } from "../../shared/types";
import { api, isAccessError, isConflict, messageOf } from "./api";

export type SaveState = "saved" | "unsaved" | "saving" | "failed" | "conflict";

interface Edits {
  title?: string;
  contentHtml?: string;
}

const TYPING_PAUSE_MS = 850;

/**
 * Saves a document shortly after typing stops.
 *
 * Text only leaves the queue once the server has confirmed it, so a failed save can be retried, and requests go
 * out one at a time, so an older save can never land on top of a newer one. If somebody else changed the text in the
 * meantime, saving stops until `settle` says which version to keep.
 */
export function useAutosave(
  onSaved: (doc: DocumentDetail, choice?: ConflictChoice) => void,
  onError: (message: string) => void,
) {
  const [state, setState] = useState<SaveState>("saved");
  const waiting = useRef<{ docId: string; edits: Edits } | null>(null);
  /** The server's text that the text on this page was based on. */
  const basedOn = useRef<string | undefined>(undefined);
  const inConflict = useRef(false);
  const timer = useRef<number | undefined>(undefined);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const callbacks = useRef({ onSaved, onError });
  callbacks.current = { onSaved, onError };

  /** Has to be told about every document that goes on the page, so it knows what later edits start from. */
  const startFrom = useCallback((doc: DocumentDetail) => {
    waiting.current = null;
    basedOn.current = doc.revision;
    inConflict.current = false;
    setState("saved");
  }, []);

  /** Saves now. With `version`, also keeps a named copy in History. Resolves to false if text is still unsaved. */
  const save = useCallback((version?: { docId: string; summary: string }, choice?: ConflictChoice): Promise<boolean> => {
    window.clearTimeout(timer.current);
    const attempt = queue.current.then(async () => {
      if (inConflict.current && !choice) return false;
      const job = waiting.current;
      const docId = job?.docId ?? version?.docId;
      if (!docId) return true;

      waiting.current = null;
      setState("saving");
      try {
        const saved = await api.updateDoc(docId, {
          ...job?.edits,
          basedOn: basedOn.current,
          onConflict: choice,
          ...(version && { createSnapshot: true, snapshotSummary: version.summary }),
        });
        basedOn.current = saved.revision;
        inConflict.current = false;
        callbacks.current.onSaved(saved, choice);
        setState(waiting.current ? "unsaved" : "saved");
        return true;
      } catch (error) {
        inConflict.current = isConflict(error);
        if (!inConflict.current) callbacks.current.onError(messageOf(error));
        if (isAccessError(error)) {
          // Retrying can't help, and keeping the text queued would trap people on a document they can't save.
          setState("saved");
          return true;
        }
        // Anything typed while the request was running is newer, so it wins.
        const newer = waiting.current as { docId: string; edits: Edits } | null;
        if (job) waiting.current = { docId, edits: { ...job.edits, ...newer?.edits } };
        setState(inConflict.current ? "conflict" : "failed");
        return false;
      }
    });
    queue.current = attempt;
    return attempt;
  }, []);

  const edit = useCallback(
    (docId: string, edits: Edits) => {
      waiting.current = { docId, edits: { ...waiting.current?.edits, ...edits } };
      if (inConflict.current) return;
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

  /** After a conflict: keeps one version in the document and sends the other to its history. */
  const settle = useCallback((choice: ConflictChoice) => save(undefined, choice), [save]);

  return { state, edit, save, settle, startFrom };
}
