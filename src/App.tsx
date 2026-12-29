import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Clock,
  Download,
  Eye,
  FileCode2,
  FileText,
  FileUp,
  Loader2,
  LogOut,
  Menu,
  Plus,
  Printer,
  Share2,
  Users,
} from "lucide-react";
import type {
  DocumentDetail,
  DocumentSummary,
  DocumentVersion,
  SharePermission,
  User,
} from "../shared/types";
import { api, ApiError } from "./lib/api";
import { Avatar } from "./components/Avatar";
import { LoginScreen } from "./components/LoginScreen";
import { RichEditor } from "./components/RichEditor";
import { ShareModal } from "./components/ShareModal";
import { Sidebar } from "./components/Sidebar";
import { UploadModal } from "./components/UploadModal";
import { VersionsDrawer } from "./components/VersionsDrawer";

interface Toast {
  id: number;
  kind: "info" | "success" | "error";
  message: string;
}

const LOGGED_OUT_KEY = "ajaia_explicit_logout";

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [owned, setOwned] = useState<DocumentSummary[]>([]);
  const [shared, setShared] = useState<DocumentSummary[]>([]);
  const [listLoading, setListLoading] = useState(false);
  const [search, setSearch] = useState("");

  const [activeDoc, setActiveDoc] = useState<DocumentDetail | null>(null);
  const [docLoading, setDocLoading] = useState(false);
  const [contentRevision, setContentRevision] = useState(0);
  const [draftTitle, setDraftTitle] = useState("");
  const [saveState, setSaveState] = useState<"saved" | "saving" | "unsaved" | "error">("saved");

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [uploadState, setUploadState] = useState<{ open: boolean; mode: "new" | "append" }>({
    open: false,
    mode: "new",
  });
  const [uploading, setUploading] = useState(false);

  const [versionsOpen, setVersionsOpen] = useState(false);
  const [versions, setVersions] = useState<DocumentVersion[]>([]);
  const [versionsLoading, setVersionsLoading] = useState(false);
  const [restoringVersion, setRestoringVersion] = useState(false);

  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastSeq = useRef(1);

  const pendingPatchRef = useRef<{ docId: string; title?: string; contentHtml?: string } | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const pushToast = useCallback((message: string, kind: Toast["kind"] = "info") => {
    const id = toastSeq.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const refreshDocLists = useCallback(async (query = "") => {
    setListLoading(true);
    try {
      const data = await api.listDocs(query);
      setOwned(data.owned);
      setShared(data.shared);
      return data;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
      } else {
        pushToast(err instanceof Error ? err.message : "Failed to load documents.", "error");
      }
      return null;
    } finally {
      setListLoading(false);
    }
  }, [pushToast]);

  const flushPendingSave = useCallback(
    async (opts?: { createSnapshot?: boolean; snapshotSummary?: string }) => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const pending = pendingPatchRef.current;
      if (!pending && !opts?.createSnapshot) return;
      const targetId = pending?.docId ?? activeDoc?.id;
      if (!targetId) return;

      pendingPatchRef.current = null;
      setSaveState("saving");
      try {
        const updated = await api.updateDoc(targetId, {
          ...(pending?.title !== undefined ? { title: pending.title } : {}),
          ...(pending?.contentHtml !== undefined ? { contentHtml: pending.contentHtml } : {}),
          ...(opts?.createSnapshot
            ? { createSnapshot: true, snapshotSummary: opts.snapshotSummary ?? "Manual save" }
            : {}),
        });
        setActiveDoc((prev) => (prev && prev.id === updated.id ? updated : prev));
        setSaveState("saved");
        setOwned((prev) =>
          prev.map((d) =>
            d.id === updated.id
              ? { ...d, title: updated.title, wordCount: updated.wordCount, updatedAt: updated.updatedAt }
              : d,
          ),
        );
        setShared((prev) =>
          prev.map((d) =>
            d.id === updated.id
              ? { ...d, title: updated.title, wordCount: updated.wordCount, updatedAt: updated.updatedAt }
              : d,
          ),
        );
        if (opts?.createSnapshot) {
          pushToast("Version snapshot saved.", "success");
        }
      } catch (err) {
        setSaveState("error");
        pushToast(err instanceof Error ? err.message : "Could not save changes.", "error");
      }
    },
    [activeDoc?.id, pushToast],
  );

  const openDocument = useCallback(
    async (docId: string) => {
      await flushPendingSave();
      setDocLoading(true);
      try {
        const detail = await api.getDoc(docId);
        setActiveDoc(detail);
        setDraftTitle(detail.title);
        setContentRevision((r) => r + 1);
        setSaveState("saved");
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "Could not open document.", "error");
      } finally {
        setDocLoading(false);
      }
    },
    [flushPendingSave, pushToast],
  );

  // Initial session bootstrap (auto-signs into Felix demo account unless explicitly logged out)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let session = await api.getSession();
        if (!session.user && session.users.length > 0 && !window.localStorage.getItem(LOGGED_OUT_KEY)) {
          const defaultUser =
            session.users.find((u) => u.email === "felix@ajaia.dev") ?? session.users[0];
          session = await api.login({ email: defaultUser.email });
          if (!cancelled) {
            pushToast(`Signed in as ${session.user?.name} — switch accounts anytime top-right.`, "info");
          }
        }
        if (cancelled) return;
        setUsers(session.users);
        setUser(session.user);
      } catch (err) {
        if (!cancelled) {
          setAuthError(err instanceof Error ? err.message : "Failed to initialize session.");
        }
      } finally {
        if (!cancelled) setAuthReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pushToast]);

  // Load document lists whenever user changes or search debounces
  useEffect(() => {
    if (!user) {
      setOwned([]);
      setShared([]);
      setActiveDoc(null);
      return;
    }
    const timer = window.setTimeout(async () => {
      const lists = await refreshDocLists(search);
      if (!lists) return;
      const allIds = new Set([...lists.owned, ...lists.shared].map((d) => d.id));
      if (!activeDoc || !allIds.has(activeDoc.id)) {
        const first = lists.owned[0] ?? lists.shared[0];
        if (first) {
          await openDocument(first.id);
        } else {
          setActiveDoc(null);
        }
      }
    }, search ? 200 : 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, search]);

  // Keyboard shortcut: Ctrl+S / Cmd+S saves a snapshot
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (activeDoc && (activeDoc.access === "owner" || activeDoc.access === "editor")) {
          void flushPendingSave({ createSnapshot: true, snapshotSummary: "Manual save (Ctrl+S)" });
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeDoc, flushPendingSave]);

  const scheduleAutosave = useCallback(
    (patch: { title?: string; contentHtml?: string }) => {
      if (!activeDoc) return;
      if (activeDoc.access !== "owner" && activeDoc.access !== "editor") return;

      pendingPatchRef.current = {
        docId: activeDoc.id,
        ...(pendingPatchRef.current?.docId === activeDoc.id ? pendingPatchRef.current : {}),
        ...patch,
      };
      setSaveState("unsaved");
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        void flushPendingSave();
      }, 850);
    },
    [activeDoc, flushPendingSave],
  );

  const handleSelectUser = async (email: string) => {
    await flushPendingSave();
    setAuthLoading(true);
    setAuthError(null);
    setAccountMenuOpen(false);
    try {
      const currentDocId = activeDoc?.id ?? null;
      const session = await api.login({ email });
      window.localStorage.removeItem(LOGGED_OUT_KEY);
      setUser(session.user);
      setUsers(session.users);
      setSearch("");
      const lists = await refreshDocLists("");
      if (lists && currentDocId) {
        const canStillOpen = [...lists.owned, ...lists.shared].some((d) => d.id === currentDocId);
        if (canStillOpen) {
          await openDocument(currentDocId);
        } else {
          const fallback = lists.owned[0] ?? lists.shared[0];
          if (fallback) await openDocument(fallback.id);
          else setActiveDoc(null);
        }
      }
      if (session.user) {
        pushToast(`Switched account to ${session.user.name} (${session.user.email})`, "success");
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sign in failed.");
      pushToast(err instanceof Error ? err.message : "Could not switch account.", "error");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCreateUser = async (email: string, name: string, roleTitle: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const session = await api.login({ email, name, roleTitle });
      window.localStorage.removeItem(LOGGED_OUT_KEY);
      setUser(session.user);
      setUsers(session.users);
      pushToast(`Created workspace account for ${name}.`, "success");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Could not create account.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await flushPendingSave();
    setAccountMenuOpen(false);
    await api.logout();
    window.localStorage.setItem(LOGGED_OUT_KEY, "1");
    setUser(null);
    setActiveDoc(null);
  };

  const handleCreateDoc = async () => {
    await flushPendingSave();
    try {
      const created = await api.createDoc({ title: "Untitled Document", contentHtml: "<p></p>" });
      await refreshDocLists(search);
      setActiveDoc(created);
      setDraftTitle(created.title);
      setContentRevision((r) => r + 1);
      setSaveState("saved");
      pushToast("Created a new document.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Failed to create document.", "error");
    }
  };

  const handleDeleteDoc = async (doc: DocumentSummary) => {
    if (!window.confirm(`Delete "${doc.title}" permanently?`)) return;
    try {
      await api.deleteDoc(doc.id);
      const lists = await refreshDocLists(search);
      if (activeDoc?.id === doc.id) {
        const next = lists?.owned[0] ?? lists?.shared[0];
        if (next) await openDocument(next.id);
        else setActiveDoc(null);
      }
      pushToast(`Deleted "${doc.title}".`, "info");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not delete document.", "error");
    }
  };

  const handleUploadFile = async (file: File, mode: "new" | "append") => {
    await flushPendingSave();
    setUploading(true);
    try {
      const res = await api.importFile(file, {
        mode,
        documentId: mode === "append" ? activeDoc?.id : undefined,
      });
      setUploadState({ open: false, mode: "new" });
      await refreshDocLists(search);
      setActiveDoc(res.document);
      setDraftTitle(res.document.title);
      setContentRevision((r) => r + 1);
      setSaveState("saved");
      pushToast(
        mode === "append"
          ? `Inserted "${res.importedFilename}" into document.`
          : `Imported "${res.importedFilename}" as a new editable document.`,
        "success",
      );
    } finally {
      setUploading(false);
    }
  };

  const handleShare = async (email: string, permission: SharePermission) => {
    if (!activeDoc) return;
    const { shares } = await api.shareDoc(activeDoc.id, email, permission);
    setActiveDoc((prev) => (prev ? { ...prev, shares, shareCount: shares.length } : prev));
    await refreshDocLists(search);
    pushToast(`Updated access for ${email} (${permission}).`, "success");
  };

  const handleRevokeShare = async (targetUserId: string) => {
    if (!activeDoc) return;
    const res = await api.revokeShare(activeDoc.id, targetUserId);
    if (user && targetUserId === user.id) {
      setShareOpen(false);
      const lists = await refreshDocLists(search);
      const next = lists?.owned[0] ?? lists?.shared[0];
      if (next) await openDocument(next.id);
      else setActiveDoc(null);
      pushToast("Removed document from your Shared list.", "info");
      return;
    }
    setActiveDoc((prev) => (prev ? { ...prev, shares: res.shares, shareCount: res.shares.length } : prev));
    await refreshDocLists(search);
    pushToast("Collaborator access revoked.", "info");
  };

  const handleOpenVersions = async () => {
    if (!activeDoc) return;
    await flushPendingSave();
    setVersionsOpen(true);
    setVersionsLoading(true);
    try {
      const { versions: list } = await api.listVersions(activeDoc.id);
      setVersions(list);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not load version history.", "error");
    } finally {
      setVersionsLoading(false);
    }
  };

  const handleRestoreVersion = async (versionId: string) => {
    if (!activeDoc) return;
    setRestoringVersion(true);
    try {
      const restored = await api.restoreVersion(activeDoc.id, versionId);
      setActiveDoc(restored);
      setDraftTitle(restored.title);
      setContentRevision((r) => r + 1);
      setSaveState("saved");
      const { versions: list } = await api.listVersions(activeDoc.id);
      setVersions(list);
      await refreshDocLists(search);
      setVersionsOpen(false);
      pushToast("Version restored cleanly.", "success");
    } catch (err) {
      pushToast(err instanceof Error ? err.message : "Could not restore version.", "error");
    } finally {
      setRestoringVersion(false);
    }
  };

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F8FA]">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin text-[#3B5BDB]" />
          Loading Ajaia Docs...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <LoginScreen
        users={users}
        loading={authLoading}
        error={authError}
        onSelectUser={handleSelectUser}
        onCreateUser={handleCreateUser}
      />
    );
  }

  const canEdit = activeDoc ? activeDoc.access === "owner" || activeDoc.access === "editor" : false;

  return (
    <div className="flex h-screen overflow-hidden bg-[#F7F8FA]">
      <Sidebar
        owned={owned}
        shared={shared}
        activeId={activeDoc?.id ?? null}
        search={search}
        loading={listLoading}
        openMobile={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSearchChange={setSearch}
        onSelect={(id) => void openDocument(id)}
        onCreate={() => void handleCreateDoc()}
        onOpenUpload={() => setUploadState({ open: true, mode: "new" })}
        onDelete={(doc) => void handleDeleteDoc(doc)}
      />

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Bar */}
        <header className="no-print flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-2.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden"
              aria-label="Open sidebar"
            >
              <Menu className="h-4 w-4" />
            </button>

            {activeDoc ? (
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <input
                  type="text"
                  aria-label="Document title"
                  value={draftTitle}
                  readOnly={!canEdit}
                  onChange={(e) => {
                    const next = e.target.value;
                    setDraftTitle(next);
                    scheduleAutosave({ title: next });
                  }}
                  onBlur={() => void flushPendingSave()}
                  placeholder="Untitled Document"
                  className={`min-w-0 flex-1 truncate rounded-md px-2 py-1 text-sm font-bold text-slate-900 focus:outline-none ${
                    canEdit
                      ? "hover:bg-slate-100/80 focus:bg-white focus:ring-2 focus:ring-[#3B5BDB]/30"
                      : "cursor-default bg-transparent"
                  }`}
                />

                {activeDoc.sourceFilename && (
                  <span
                    className="hidden shrink-0 items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 md:inline-flex"
                    title={`Imported from ${activeDoc.sourceFilename}`}
                  >
                    <FileUp className="h-3 w-3 text-slate-400" />
                    {activeDoc.sourceFilename}
                  </span>
                )}

                <span className="hidden shrink-0 items-center gap-1 text-xs text-slate-400 sm:inline-flex">
                  {!canEdit ? (
                    <>
                      <Eye className="h-3.5 w-3.5 text-amber-600" />
                      <span className="text-amber-700">View only</span>
                    </>
                  ) : saveState === "saving" ? (
                    <>
                      <Loader2 className="h-3 w-3 animate-spin text-[#3B5BDB]" />
                      Saving...
                    </>
                  ) : saveState === "unsaved" ? (
                    "Unsaved..."
                  ) : saveState === "error" ? (
                    <span className="text-red-600">Save failed</span>
                  ) : (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      Saved
                    </>
                  )}
                </span>
              </div>
            ) : (
              <span className="text-sm font-semibold text-slate-500">No document selected</span>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex shrink-0 items-center gap-2">
            {activeDoc && (
              <>
                <button
                  type="button"
                  onClick={() => void handleOpenVersions()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                  title="Version history"
                >
                  <Clock className="h-3.5 w-3.5 text-slate-500" />
                  <span className="hidden md:inline">History</span>
                </button>

                {/* Export dropdown */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setExportMenuOpen((v) => !v);
                      setAccountMenuOpen(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
                    title="Export document"
                  >
                    <Download className="h-3.5 w-3.5 text-slate-500" />
                    <span className="hidden md:inline">Export</span>
                  </button>
                  {exportMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-20" onClick={() => setExportMenuOpen(false)} />
                      <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-xl border border-slate-200 bg-white py-1 shadow-lg">
                        <a
                          href={api.exportUrl(activeDoc.id, "md")}
                          onClick={() => setExportMenuOpen(false)}
                          className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#3B5BDB]" />
                          Download Markdown (.md)
                        </a>
                        <a
                          href={api.exportUrl(activeDoc.id, "html")}
                          onClick={() => setExportMenuOpen(false)}
                          className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <FileCode2 className="h-3.5 w-3.5 text-emerald-600" />
                          Download HTML (.html)
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            setExportMenuOpen(false);
                            window.print();
                          }}
                          className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          <Printer className="h-3.5 w-3.5 text-slate-500" />
                          Print / Save as PDF
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Share Button */}
                <button
                  type="button"
                  onClick={() => setShareOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B5BDB] px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#364FC7]"
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Share
                  {activeDoc.shares.length > 0 && (
                    <span className="rounded-full bg-white/20 px-1.5 text-[10px]">
                      {activeDoc.shares.length}
                    </span>
                  )}
                </button>
              </>
            )}

            {/* Account Switcher */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAccountMenuOpen((v) => !v);
                  setExportMenuOpen(false);
                }}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pr-2.5 pl-1 text-xs font-medium text-slate-800 transition hover:border-slate-300 hover:bg-white"
              >
                <Avatar user={user} size="sm" />
                <span className="hidden max-w-[110px] truncate sm:inline">{user.name.split(" ")[0]}</span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {accountMenuOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setAccountMenuOpen(false)} />
                  <div className="absolute right-0 z-30 mt-1.5 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                    <div className="border-b border-slate-100 px-2.5 py-2">
                      <div className="text-xs font-bold text-slate-900">{user.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {user.email} · {user.roleTitle}
                      </div>
                    </div>
                    <div className="px-2.5 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
                      Switch Demo Account
                    </div>
                    <div className="space-y-0.5">
                      {users.map((u) => {
                        const active = u.id === user.id;
                        return (
                          <button
                            key={u.id}
                            type="button"
                            disabled={active || authLoading}
                            onClick={() => void handleSelectUser(u.email)}
                            className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition ${
                              active ? "bg-indigo-50 font-semibold text-[#3B5BDB]" : "text-slate-700 hover:bg-slate-50"
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <Avatar user={u} size="xs" />
                              <span className="truncate">{u.name}</span>
                            </span>
                            {active && <Check className="h-3.5 w-3.5" />}
                          </button>
                        );
                      })}
                    </div>
                    <div className="mt-1.5 border-t border-slate-100 pt-1.5">
                      <button
                        type="button"
                        onClick={() => void handleLogout()}
                        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign out / Create new user
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Read-only Banner for Viewers */}
        {activeDoc && !canEdit && (
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
              <span>
                You have <strong>view-only</strong> access to this document (owned by{" "}
                <strong>{activeDoc.owner.name}</strong>). Editing and saving are locked.
              </span>
            </div>
            <button
              type="button"
              onClick={() => void handleSelectUser(activeDoc.owner.email)}
              className="rounded-md bg-amber-900/10 px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-900/15"
            >
              Switch to {activeDoc.owner.name.split(" ")[0]} (Owner)
            </button>
          </div>
        )}

        {/* Editor or Empty State */}
        {docLoading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-[#3B5BDB]" />
            Opening document...
          </div>
        ) : activeDoc ? (
          <>
            <RichEditor
              docId={activeDoc.id}
              contentHtml={activeDoc.contentHtml}
              contentRevision={contentRevision}
              canEdit={canEdit}
              saving={saveState === "saving"}
              onChange={(html) => scheduleAutosave({ contentHtml: html })}
              onSaveSnapshot={() =>
                void flushPendingSave({ createSnapshot: true, snapshotSummary: "Manual checkpoint" })
              }
              onOpenInsertFile={() => setUploadState({ open: true, mode: "append" })}
            />
            {/* Status Footer */}
            <footer className="no-print flex items-center justify-between border-t border-slate-200/80 bg-white px-5 py-1.5 text-[11px] text-slate-500">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <Avatar user={activeDoc.owner} size="xs" />
                  <span>
                    Owner: <strong className="text-slate-700">{activeDoc.owner.name}</strong>
                  </span>
                </span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden items-center gap-1 sm:inline-flex">
                  <Users className="h-3 w-3" />
                  {activeDoc.shares.length === 0
                    ? "Private"
                    : `Shared with ${activeDoc.shares.length} teammate${activeDoc.shares.length > 1 ? "s" : ""}`}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span>{activeDoc.wordCount} words</span>
                <span>·</span>
                <span>
                  Updated{" "}
                  {new Date(activeDoc.updatedAt).toLocaleTimeString("en-US", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </div>
            </footer>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-[#3B5BDB]">
              <FileText className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-base font-bold text-slate-900">Start writing in Ajaia Docs</h2>
            <p className="mt-1 max-w-sm text-xs text-slate-500">
              Create a blank rich-text document or import an existing .md, .txt, or .docx file into your workspace.
            </p>
            <div className="mt-5 flex items-center gap-2.5">
              <button
                type="button"
                onClick={() => void handleCreateDoc()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B5BDB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#364FC7]"
              >
                <Plus className="h-4 w-4" /> New Document
              </button>
              <button
                type="button"
                onClick={() => setUploadState({ open: true, mode: "new" })}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileUp className="h-4 w-4 text-[#3B5BDB]" /> Import File
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modals & Drawers */}
      <UploadModal
        open={uploadState.open}
        initialMode={uploadState.mode}
        canAppendToCurrent={Boolean(activeDoc && canEdit)}
        currentDocTitle={activeDoc?.title ?? null}
        uploading={uploading}
        onClose={() => setUploadState({ open: false, mode: "new" })}
        onUpload={handleUploadFile}
      />

      {activeDoc && (
        <ShareModal
          open={shareOpen}
          doc={activeDoc}
          currentUser={user}
          allUsers={users}
          onClose={() => setShareOpen(false)}
          onShare={handleShare}
          onRevoke={handleRevokeShare}
          onSwitchUser={handleSelectUser}
        />
      )}

      <VersionsDrawer
        open={versionsOpen}
        versions={versions}
        loading={versionsLoading}
        canEdit={canEdit}
        restoring={restoringVersion}
        onClose={() => setVersionsOpen(false)}
        onRestore={handleRestoreVersion}
      />

      {/* Toast Stack */}
      <div className="no-print pointer-events-none fixed right-4 bottom-10 z-50 flex flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto rounded-xl px-4 py-2.5 text-xs font-medium shadow-lg ring-1 ${
              t.kind === "error"
                ? "bg-red-600 text-white ring-red-700"
                : t.kind === "success"
                  ? "bg-slate-900 text-white ring-slate-800"
                  : "bg-white text-slate-800 ring-slate-200"
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>
    </div>
  );
}
