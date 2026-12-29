import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import { flushSync } from "react-dom";
import type { DocumentDetail, DocumentSummary, DocumentVersion, SharePermission, User } from "../../shared/types";
import { api, messageOf } from "../lib/api";
import { whyNotUploadable } from "../lib/files";
import { dayAndTime, firstName } from "../lib/format";
import { documentIdFromPath, documentPath } from "../lib/route";
import { useDocumentLists } from "../lib/useDocumentLists";
import { useOpenDocument } from "../lib/useOpenDocument";
import { AccountMenu } from "./AccountMenu";
import { ConfirmDialog } from "./Dialog";
import { DocumentHeader } from "./DocumentHeader";
import { DocumentList } from "./DocumentList";
import { DocumentView } from "./DocumentView";
import { HistoryList } from "./HistoryList";
import { RichEditor } from "./RichEditor";
import { ShareModal } from "./ShareModal";
import { Sidebar } from "./Sidebar";
import type { Notify } from "./Toasts";
import { UploadModal } from "./UploadModal";

/** Set while someone keeps the sidebar hidden, so it's still hidden after a reload. */
const SIDEBAR_HIDDEN_KEY = "ajaia_sidebar_hidden";

interface WorkspaceProps {
  user: User;
  users: User[];
  notify: Notify;
  onSwitchAccount: (email: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onReloadSession: () => Promise<void>;
}

type OpenDialog =
  | { kind: "share" }
  | { kind: "leave" }
  | { kind: "upload"; into: DocumentDetail | null }
  | { kind: "delete"; doc: DocumentSummary };

interface HistoryState {
  docId: string;
  versions: DocumentVersion[] | null;
  /** null means the document as it is now. */
  selectedId: string | null;
}

export function Workspace({ user, users, notify, onSwitchAccount, onSignOut, onReloadSession }: WorkspaceProps) {
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [openHistory, setHistory] = useState<HistoryState | null>(null);
  const [sidebarHidden, setSidebarHidden] = useState(() => window.localStorage.getItem(SIDEBAR_HIDDEN_KEY) !== null);
  /** The same sidebar on a small screen, where it slides in over the page and leaves again after each choice. */
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const [newId, setNewId] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const lists = useDocumentLists(search, () => void onReloadSession());
  const page = useOpenDocument({ documents: lists.all, notify });
  const { doc } = page;
  const { refresh } = lists;
  const { open: openPage, show, close, save, saveBeforeLeaving } = page;

  const canEdit = doc !== null && doc.access !== "viewer";
  const history = openHistory && openHistory.docId === doc?.id ? openHistory : null;
  const selectedVersion = history?.versions?.find((version) => version.id === history.selectedId) ?? null;
  // History is a list in the sidebar, so it brings the sidebar back for as long as it's open.
  const sidebarShown = !sidebarHidden || history !== null;

  const open = useCallback(
    async (id: string, address?: "push" | "replace") => {
      setDrawerOpen(false);
      setHistory(null);
      await openPage(id, address);
    },
    [openPage],
  );

  /** The document in the address bar, or else the one that changed last. */
  const start = useCallback(async () => {
    const linked = documentIdFromPath(window.location.pathname);
    try {
      const [{ owned, shared }] = await Promise.all([refresh(), linked && open(linked, "replace")]);
      const first = owned[0] ?? shared[0];
      if (!linked && first) await open(first.id, "replace");
    } catch {
      close("not-loaded");
    }
  }, [close, open, refresh]);

  useEffect(() => void start(), [start]);

  /** After the open document is gone. */
  const openAnother = async () => {
    const { owned, shared } = await refresh();
    const next = owned[0] ?? shared[0];
    if (next) await open(next.id, "replace");
    else close();
  };

  /** Runs something the person asked for, and tells them if it didn't work. */
  const attempt = async (action: () => Promise<void>) => {
    try {
      await action();
    } catch (error) {
      notify(messageOf(error), "error");
    }
  };

  const create = () =>
    attempt(async () => {
      if (!(await saveBeforeLeaving())) return;
      const created = await api.createDoc({ title: "Untitled Document", contentHtml: "<p></p>" });
      setNewId(created.id);
      setHistory(null);
      setDrawerOpen(false);
      show(created);
      await refresh();
    });

  const remove = (target: DocumentSummary) =>
    attempt(async () => {
      setDialog(null);
      const wasOpen = target.id === doc?.id;
      if (wasOpen) await save();
      await api.deleteDoc(target.id);
      notify(`Deleted “${target.title}”.`);
      if (wasOpen) await openAnother();
      else await refresh();
    });

  /** Makes a new document from a file, or adds the file's text to an open one. Throws if it can't. */
  const upload = async (file: File, into: DocumentDetail | null) => {
    // Inserting changes someone's document, so keep a version from just before.
    const before = into ? { docId: into.id, summary: `Before inserting ${file.name}`.slice(0, 120) } : undefined;
    if (!(await save(before))) throw new Error("Your last changes aren't saved yet. Try again in a moment.");

    const scrolled = scroller.current?.scrollTop ?? 0;
    const endOfText = scroller.current?.querySelector(".doc-text > :last-child")?.getBoundingClientRect().bottom ?? 0;
    const imported = await api.importFile(file, into ? { mode: "append", documentId: into.id } : { mode: "new" });
    flushSync(() => {
      setDialog(null);
      setHistory(null);
      setDrawerOpen(false);
      show(imported.document);
    });
    // Bring the place where the old text ended, and the new text starts, to the middle of the window.
    if (into) scroller.current?.scrollTo({ top: scrolled + endOfText - window.innerHeight / 2, behavior: "smooth" });
    notify(into ? `Added ${file.name} at the end.` : `${file.name} is now a document that only you can open.`);
    await refresh();
  };

  const drop = (event: DragEvent) => {
    if (!hasFile(event)) return;
    event.preventDefault();
    setDraggingFile(false);
    const file = event.dataTransfer.files[0];
    if (dialog || !file) return;
    const problem = whyNotUploadable(file);
    if (problem) notify(problem, "error");
    else void attempt(() => upload(file, null));
  };

  const loadVersions = async (docId: string) => {
    const { versions } = await api.listVersions(docId);
    // By now, history may have been closed or belong to another document.
    setHistory((open) => (open?.docId === docId ? { docId, versions, selectedId: null } : open));
  };

  const toggleHistory = () =>
    attempt(async () => {
      if (history || !doc) {
        setHistory(null);
        return;
      }
      if (!(await saveBeforeLeaving())) return;
      setHistory({ docId: doc.id, versions: null, selectedId: null });
      setDrawerOpen(true);
      try {
        await loadVersions(doc.id);
      } catch (error) {
        setHistory(null);
        throw error;
      }
    });

  const saveVersion = async () => {
    if (!doc || !canEdit) return;
    if (!(await save({ docId: doc.id, summary: "Saved version" }))) return;
    notify("Version saved. You can go back to it from History.");
    if (history) await attempt(() => loadVersions(doc.id));
  };

  const restore = (version: DocumentVersion) =>
    attempt(async () => {
      if (!doc) return;
      // Restoring replaces the text, so what's there now becomes a version too.
      if (!(await save({ docId: doc.id, summary: "Before going back to an older version" }))) return;
      show(await api.restoreVersion(doc.id, version.id));
      await Promise.all([loadVersions(doc.id), refresh()]);
      notify("Restored. What you had before is in History as well.");
    });

  const share = async (email: string, permission: SharePermission) => {
    if (!doc) return;
    page.setShares((await api.shareDoc(doc.id, email, permission)).shares);
    await refresh();
  };

  const revoke = async (userId: string) => {
    if (!doc) return;
    page.setShares((await api.revokeShare(doc.id, userId)).shares);
    await refresh();
  };

  const leave = () =>
    attempt(async () => {
      if (!doc) return;
      setDialog(null);
      await save();
      await api.revokeShare(doc.id, user.id);
      notify(`You left “${doc.title}”.`);
      await openAnother();
    });

  const openShare = () => {
    setDialog({ kind: "share" });
    void onReloadSession(); // Someone may have added an account since this page loaded.
  };

  const copyLink = async () => {
    if (!doc) return;
    try {
      await navigator.clipboard.writeText(window.location.origin + documentPath(doc.id));
      notify("Link copied.");
    } catch {
      notify("The browser didn't allow copying. The same link is in your address bar.", "error");
    }
  };

  const switchAccount = async (email: string) => {
    if (await saveBeforeLeaving()) await onSwitchAccount(email);
  };

  const signOut = async () => {
    if (await saveBeforeLeaving()) await onSignOut();
  };

  const toggleSidebar = () => {
    setHistory(null);
    setSidebarHidden(sidebarShown);
    if (sidebarShown) window.localStorage.setItem(SIDEBAR_HIDDEN_KEY, "1");
    else window.localStorage.removeItem(SIDEBAR_HIDDEN_KEY);
  };

  const shortcuts = useRef({ saveVersion, toggleSidebar });
  shortcuts.current = { saveVersion, toggleSidebar };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Many keyboards type a backslash with AltGr, which arrives here as Ctrl and Alt together.
      if (event.altKey || !(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        void shortcuts.current.saveVersion();
      } else if (event.key === "\\") {
        event.preventDefault();
        shortcuts.current.toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  /** The lists lag a few seconds behind, so the open document's entry is taken from the page itself. */
  const upToDate = (items: DocumentSummary[]) =>
    items.map((item) =>
      item.id === doc?.id
        ? { ...item, title: page.title || item.title, updatedAt: doc.updatedAt, shareCount: doc.shares.length }
        : item,
    );

  return (
    <div
      className="app-frame relative flex h-dvh overflow-hidden"
      onDragEnter={(event) => setDraggingFile(!dialog && hasFile(event))}
      onDragOver={(event) => hasFile(event) && event.preventDefault()}
      onDragLeave={(event) => event.relatedTarget === null && setDraggingFile(false)}
      onDrop={drop}
    >
      <button
        type="button"
        className="sidebar-toggle no-print"
        aria-expanded={sidebarShown}
        aria-label={sidebarShown ? "Hide sidebar" : "Show sidebar"}
        data-tip={sidebarShown ? "Hide sidebar (Ctrl+\\)" : "Show sidebar (Ctrl+\\)"}
        onClick={toggleSidebar}
      >
        {sidebarShown ? <PanelLeftClose className="size-5" /> : <PanelLeftOpen className="size-5" />}
      </button>

      <Sidebar shown={sidebarShown} open={drawerOpen} onClose={() => setDrawerOpen(false)}>
        {history && doc ? (
          <HistoryList
            title={page.title}
            versions={history.versions}
            selectedId={history.selectedId}
            onSelect={(selectedId) => {
              setHistory({ ...history, selectedId });
              setDrawerOpen(false);
              scroller.current?.scrollTo({ top: 0 });
            }}
            onClose={() => setHistory(null)}
          />
        ) : (
          <DocumentList
            documents={lists.shown && { owned: upToDate(lists.shown.owned), shared: upToDate(lists.shown.shared) }}
            activeId={page.openingId ?? doc?.id ?? null}
            search={search}
            onSearch={setSearch}
            onOpen={(id) => void open(id)}
            onCreate={() => void create()}
            onUpload={() => setDialog({ kind: "upload", into: null })}
            onDelete={(target) => setDialog({ kind: "delete", doc: target })}
          />
        )}
      </Sidebar>

      <main className="flex min-w-0 flex-1 flex-col">
        <DocumentHeader
          doc={doc}
          title={page.title}
          canEdit={canEdit}
          previewing={selectedVersion !== null}
          isNew={doc !== null && doc.id === newId}
          saveState={page.saveState}
          historyOpen={history !== null}
          sidebarShown={sidebarShown}
          account={
            <AccountMenu
              user={user}
              users={users}
              onSwitch={(email) => void switchAccount(email)}
              onSignOut={() => void signOut()}
            />
          }
          onOpenSidebar={() => setDrawerOpen(true)}
          onTitleChange={page.changeTitle}
          onTitleDone={page.finishTitle}
          onTitleEnter={() => page.editorRef.current?.commands.focus("start")}
          onRetrySave={() => void save()}
          onToggleHistory={() => void toggleHistory()}
          onShare={openShare}
        />

        {page.saveState === "conflict" ? (
          <div role="alert" className="notice no-print bg-caution text-caution-ink">
            <p className="min-w-60 flex-1">
              <strong>Someone else changed this while you were writing.</strong> Which version should stay? The other
              one goes to History.
            </p>
            <button type="button" className="button button-navy" onClick={() => void page.settle("keep-mine")}>
              Keep mine
            </button>
            <button type="button" className="button button-sky" onClick={() => void page.settle("keep-theirs")}>
              Use theirs
            </button>
          </div>
        ) : (
          page.outdated && (
            <div role="alert" className="notice no-print bg-caution text-caution-ink">
              <p className="min-w-60 flex-1">
                <strong>Someone else just changed this.</strong> You’re looking at the text from before.
              </p>
              <button type="button" className="button button-navy" onClick={() => void page.catchUp()}>
                Show the latest
              </button>
            </div>
          )
        )}

        <div key={doc?.id} ref={scroller} className="page" aria-busy={page.openingId !== null}>
          {doc ? (
            <article className="fill">
              {selectedVersion && (
                <>
                  <div className="strip notice no-print bg-navy text-white">
                    <p className="min-w-60 flex-1">
                      This is the version from {dayAndTime(selectedVersion.createdAt)}
                      {selectedVersion.title !== doc.title && <>, when it was called “{selectedVersion.title}”</>}.
                    </p>
                    {canEdit && (
                      <button type="button" className="button button-sky" onClick={() => void restore(selectedVersion)}>
                        Restore this version
                      </button>
                    )}
                  </div>
                  <DocumentView html={selectedVersion.contentHtml} />
                </>
              )}

              {/* Hidden rather than removed while an old version is showing, so the cursor and undo steps survive. */}
              <div className="fill" hidden={selectedVersion !== null}>
                {canEdit ? (
                  <RichEditor
                    key={`${doc.id} ${page.revision}`}
                    initialHtml={doc.contentHtml}
                    editorRef={page.editorRef}
                    onChange={page.changeText}
                    onInsertFile={() => setDialog({ kind: "upload", into: doc })}
                    onSaveVersion={() => void saveVersion()}
                  />
                ) : (
                  <>
                    <div className="strip notice no-print bg-caution text-caution-ink">
                      <p className="min-w-60 flex-1">
                        <strong>View only.</strong> {doc.owner.name} owns this document and can let you edit it.
                      </p>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => void switchAccount(doc.owner.email)}
                      >
                        Switch to {firstName(doc.owner.name)}
                      </button>
                    </div>
                    <DocumentView html={doc.contentHtml} />
                  </>
                )}
              </div>
            </article>
          ) : page.problem === "no-access" ? (
            <Message title={`${firstName(user.name)} can’t open this document`}>
              <p>
                Either it was deleted, or nobody has shared it with {user.email}. Its owner can give you access.
                Everything you can open is in your list of documents.
              </p>
            </Message>
          ) : page.problem === "not-loaded" ? (
            <Message title="Your documents didn’t load">
              <p>Check your connection, then try again.</p>
              <button type="button" className="button button-navy" onClick={() => void start()}>
                Try again
              </button>
            </Message>
          ) : lists.all && lists.all.owned.length + lists.all.shared.length === 0 ? (
            <Message title="Nothing here yet">
              <p>Start writing, or bring in something you already have. Whatever you add stays private until you share it.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" className="button button-navy" onClick={() => void create()}>
                  New document
                </button>
                <button
                  type="button"
                  className="button button-sky"
                  onClick={() => setDialog({ kind: "upload", into: null })}
                >
                  Upload a file
                </button>
              </div>
            </Message>
          ) : (
            <LoadingPage />
          )}
        </div>
      </main>

      {draggingFile && (
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center bg-navy/80 p-6" role="status">
          <div className="dropzone max-w-lg bg-white px-12 py-16" data-over="true">
            <p className="text-2xl font-bold text-balance">Drop it to make a new document</p>
            <p>.docx, .md or .txt, 5 MB at most</p>
          </div>
        </div>
      )}

      {dialog?.kind === "upload" && (
        <UploadModal
          intoTitle={dialog.into?.title ?? null}
          onUpload={(file) => upload(file, dialog.into)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "share" && doc && (
        <ShareModal
          doc={doc}
          currentUser={user}
          users={users}
          onShare={share}
          onRevoke={revoke}
          onLeave={() => setDialog({ kind: "leave" })}
          onSwitchAccount={(email) => void switchAccount(email)}
          onCopyLink={() => void copyLink()}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "leave" && doc && (
        <ConfirmDialog
          title={`Leave “${doc.title}”?`}
          body={`You won’t be able to open it any more, unless ${firstName(doc.owner.name)} shares it with you again.`}
          action="Leave"
          onConfirm={() => void leave()}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "delete" && (
        <ConfirmDialog
          title={`Delete “${dialog.doc.title}”?`}
          body={
            dialog.doc.shareCount > 0
              ? "The people you shared it with lose it too, and its history goes with it. This can’t be undone."
              : "Its history goes with it. This can’t be undone."
          }
          action="Delete"
          onConfirm={() => void remove(dialog.doc)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function hasFile(event: DragEvent): boolean {
  return event.dataTransfer.types.includes("Files");
}

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-5 px-(--edge) py-12">
      <h1 className="text-3xl font-bold text-balance">{title}</h1>
      <div className="max-w-prose space-y-5 text-base text-ink-soft">{children}</div>
    </div>
  );
}

function LoadingPage() {
  return (
    <div className="late space-y-5 px-(--edge) pt-6" role="status" aria-label="Loading">
      <span className="placeholder-line h-8 w-2/3" />
      <span className="placeholder-line" />
      <span className="placeholder-line w-11/12" />
      <span className="placeholder-line w-3/4" />
    </div>
  );
}
