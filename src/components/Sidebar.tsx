import {
  FileText,
  FileUp,
  FolderOpen,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import type { DocumentSummary } from "../../shared/types";
import { Avatar } from "./Avatar";

interface SidebarProps {
  owned: DocumentSummary[];
  shared: DocumentSummary[];
  activeId: string | null;
  search: string;
  loading: boolean;
  openMobile: boolean;
  onCloseMobile: () => void;
  onSearchChange: (q: string) => void;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onOpenUpload: () => void;
  onDelete: (doc: DocumentSummary) => void;
}

function formatRelative(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function Sidebar({
  owned,
  shared,
  activeId,
  search,
  loading,
  openMobile,
  onCloseMobile,
  onSearchChange,
  onSelect,
  onCreate,
  onOpenUpload,
  onDelete,
}: SidebarProps) {
  const content = (
    <aside className="no-print flex h-full w-72 flex-col border-r border-slate-200/80 bg-white">
      {/* Brand Header */}
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#3B5BDB] text-white shadow-xs">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-slate-900">Ajaia Docs</div>
            <div className="text-[11px] text-slate-400">Team Workspace</div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 md:hidden"
          aria-label="Close sidebar"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Primary Actions */}
      <div className="grid grid-cols-2 gap-2 px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onCreate();
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#3B5BDB] px-3 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#364FC7]"
        >
          <Plus className="h-3.5 w-3.5" />
          New Doc
        </button>
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onOpenUpload();
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
        >
          <FileUp className="h-3.5 w-3.5 text-[#3B5BDB]" />
          Import File
        </button>
      </div>

      {/* Search */}
      <div className="px-3 pt-3 pb-2">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search documents..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50/70 py-1.5 pr-7 pl-8 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#3B5BDB] focus:bg-white focus:outline-none"
          />
          {search && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              aria-label="Clear search"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Document Lists */}
      <div className="flex-1 space-y-5 overflow-y-auto px-2.5 py-2">
        {/* Owned Section */}
        <section>
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              <FolderOpen className="h-3.5 w-3.5" />
              My Documents
            </span>
            <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
              {owned.length}
            </span>
          </div>

          {owned.length === 0 ? (
            <p className="px-2 py-2 text-xs text-slate-400">
              {loading ? "Loading..." : search ? "No matching owned docs." : "No documents yet. Create or import one."}
            </p>
          ) : (
            <div className="space-y-1">
              {owned.map((doc) => {
                const active = doc.id === activeId;
                return (
                  <div
                    key={doc.id}
                    className={`group relative rounded-lg transition ${
                      active
                        ? "bg-indigo-50/90 text-slate-900 ring-1 ring-indigo-200"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelect(doc.id);
                        onCloseMobile();
                      }}
                      className="w-full px-2.5 py-2 pr-8 text-left"
                    >
                      <div className="truncate text-xs font-semibold text-slate-900">{doc.title}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                        <span>{formatRelative(doc.updatedAt)}</span>
                        <span>·</span>
                        <span>{doc.wordCount}w</span>
                        {doc.shareCount > 0 && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-indigo-100/80 px-1.5 py-0.2 text-[10px] font-medium text-indigo-700">
                            <Users className="h-2.5 w-2.5" />
                            {doc.shareCount}
                          </span>
                        )}
                        {doc.sourceFilename && (
                          <span
                            className="max-w-[90px] truncate rounded bg-slate-100 px-1 text-[10px] text-slate-500"
                            title={`Imported from ${doc.sourceFilename}`}
                          >
                            {doc.sourceFilename}
                          </span>
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDelete(doc);
                      }}
                      className="absolute top-2 right-1.5 rounded p-1 text-slate-400 opacity-0 transition group-hover:opacity-100 hover:bg-red-50 hover:text-red-600"
                      title="Delete document"
                      aria-label={`Delete ${doc.title}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Shared With Me Section */}
        <section>
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
              <Users className="h-3.5 w-3.5 text-emerald-600" />
              Shared with Me
            </span>
            <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
              {shared.length}
            </span>
          </div>

          {shared.length === 0 ? (
            <p className="px-2 py-2 text-xs text-slate-400">
              {search ? "No matching shared docs." : "No documents shared with this account yet."}
            </p>
          ) : (
            <div className="space-y-1">
              {shared.map((doc) => {
                const active = doc.id === activeId;
                const isEditor = doc.access === "editor";
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => {
                      onSelect(doc.id);
                      onCloseMobile();
                    }}
                    className={`w-full rounded-lg px-2.5 py-2 text-left transition ${
                      active
                        ? "bg-emerald-50/80 text-slate-900 ring-1 ring-emerald-200"
                        : "bg-slate-50/40 text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900">{doc.title}</span>
                      <span
                        className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                          isEditor
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {isEditor ? "Editor" : "Viewer"}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Avatar user={doc.owner} size="xs" />
                      <span className="truncate">Owner: {doc.owner.name.split(" ")[0]}</span>
                      <span>·</span>
                      <span>{formatRelative(doc.updatedAt)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Footer Note */}
      <div className="border-t border-slate-100 px-4 py-2.5 text-[11px] text-slate-400">
        Import formats: <span className="font-medium text-slate-600">.md, .txt, .docx</span> (max 5 MB)
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full md:block">{content}</div>
      {openMobile && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}
