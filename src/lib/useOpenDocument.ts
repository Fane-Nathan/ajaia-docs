import type { Editor } from "@tiptap/react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DocumentDetail, DocumentShare, DocumentsListResponse } from "../../shared/types";
import type { Notify } from "../components/Toasts";
import { api, isAccessError, messageOf } from "./api";
import { documentIdFromPath, showInAddressBar } from "./route";
import { useAutosave } from "./useAutosave";

/** Why there is no document on the page, when there should be one. */
export type Problem = "no-access" | "not-loaded" | null;

interface Options {
  /** Everything this account can open, refreshed regularly. That's how changes made elsewhere get noticed. */
  documents: DocumentsListResponse | null;
  notify: Notify;
}

/** The document on the page: opening it, saving it, and keeping up when somebody else changes it. */
export function useOpenDocument({ documents, notify }: Options) {
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [title, setTitle] = useState("");
  /** Goes up when the editor has to start again from the server's text instead of carrying on from its own. */
  const [revision, setRevision] = useState(0);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [problem, setProblem] = useState<Problem>(null);
  const [outdated, setOutdated] = useState(false);

  const editorRef = useRef<Editor | null>(null);
  const newestRequest = useRef(0);

  const {
    state: saveState,
    edit,
    save,
    settle,
    startFrom,
  } = useAutosave(
    (saved, choice) => {
      if (choice === "keep-theirs") show(saved, "replace");
      else setDoc((current) => (current?.id === saved.id ? saved : current));
    },
    (message) => notify(message, "error"),
  );

  const latest = useRef({ doc, saveState });
  latest.current = { doc, saveState };

  /** Puts a document the server just sent on the page. */
  const show = useCallback((next: DocumentDetail, address: "push" | "replace" = "push") => {
    newestRequest.current += 1; // Whatever was still loading is no longer wanted.
    setOpeningId(null);
    setProblem(null);
    setOutdated(false);
    startFrom(next);
    setDoc(next);
    setTitle(next.title);
    setRevision((count) => count + 1);
    showInAddressBar(next.id, address);
  }, [startFrom]);

  const close = useCallback((why: Problem = null) => {
    newestRequest.current += 1;
    setOpeningId(null);
    setDoc(null);
    setProblem(why);
    if (!why) showInAddressBar(null, "replace");
  }, []);

  /** Saves anything still waiting. If that fails, says so and returns false, so nobody walks away from lost text. */
  const saveBeforeLeaving = useCallback(async () => {
    const saved = await save();
    if (!saved) notify("Your last changes aren't saved yet, so this document stays open.", "error");
    return saved;
  }, [notify, save]);

  /** Resolves to false if this account can't open the document, or can't any more. */
  const open = useCallback(
    async (id: string, address: "push" | "replace" = "push") => {
      const request = ++newestRequest.current;
      if (!(await saveBeforeLeaving())) return true;
      setOpeningId(id);
      setProblem(null);
      try {
        const next = await api.getDoc(id);
        if (request === newestRequest.current) show(next, address);
      } catch (error) {
        if (request !== newestRequest.current) return true;
        if (isAccessError(error)) {
          close("no-access");
          showInAddressBar(id, address);
          return false;
        }
        if (latest.current.doc) {
          setOpeningId(null);
          notify(messageOf(error), "error");
        } else {
          close("not-loaded");
        }
      }
      return true;
    },
    [close, notify, saveBeforeLeaving, show],
  );

  useEffect(() => {
    const onBackOrForward = () => {
      const id = documentIdFromPath(window.location.pathname);
      if (id) void open(id, "replace");
    };
    window.addEventListener("popstate", onBackOrForward);
    return () => window.removeEventListener("popstate", onBackOrForward);
  }, [open]);

  useEffect(() => {
    document.title = doc ? `${title || "Untitled"} | Ajaia Docs` : "Ajaia Docs";
  }, [doc, title]);

  /** Fetches the document again. The editor only restarts if its text really changed. */
  const catchUp = useCallback(async () => {
    const id = latest.current.doc?.id;
    if (!id) return;
    try {
      const next = await api.getDoc(id);
      const current = latest.current;
      if (current.doc?.id !== id || current.saveState !== "saved") return;
      if (next.revision === current.doc.revision && next.title === current.doc.title) setDoc(next);
      else show(next, "replace");
    } catch (error) {
      if (isAccessError(error) && latest.current.doc?.id === id) close("no-access");
    }
  }, [close, show]);

  const listed = documents && doc && [...documents.owned, ...documents.shared].find((item) => item.id === doc.id);
  const textChanged = Boolean(listed && doc && listed.updatedAt > doc.updatedAt);
  const accessChanged = Boolean(
    documents && doc && (listed?.access !== doc.access || listed.shareCount !== doc.shares.length),
  );
  const isBehind = saveState === "saved" && !openingId && (textChanged || accessChanged);

  useEffect(() => {
    if (!isBehind) {
      setOutdated(false);
      return;
    }
    // Swapping the text under someone who is writing would be jarring, so let them choose the moment.
    const isWriting = document.hasFocus() && editorRef.current?.isFocused;
    if (textChanged && isWriting) setOutdated(true);
    else void catchUp();
  }, [isBehind, textChanged, documents, catchUp]);

  const changeText = useCallback(
    (contentHtml: string) => {
      if (latest.current.doc) edit(latest.current.doc.id, { contentHtml });
    },
    [edit],
  );

  const changeTitle = (next: string) => {
    setTitle(next);
    if (doc && next.trim()) edit(doc.id, { title: next });
  };

  /** A document always has a title. Leaving the field empty brings the previous one back. */
  const finishTitle = () => {
    if (doc && !title.trim()) changeTitle(doc.title);
    void save();
  };

  const setShares = (shares: DocumentShare[]) => {
    setDoc((current) => current && { ...current, shares, shareCount: shares.length });
  };

  return {
    doc,
    title,
    revision,
    openingId,
    problem,
    outdated,
    saveState,
    editorRef,
    open,
    show,
    close,
    catchUp,
    save,
    settle,
    saveBeforeLeaving,
    changeText,
    changeTitle,
    finishTitle,
    setShares,
  };
}
