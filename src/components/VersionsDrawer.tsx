import { useState } from "react";
import { Clock, RotateCcw, X } from "lucide-react";
import type { DocumentVersion } from "../../shared/types";
import { Avatar } from "./Avatar";

interface VersionsDrawerProps {
  open: boolean;
  versions: DocumentVersion[];
  loading: boolean;
  canEdit: boolean;
  restoring: boolean;
  onClose: () => void;
  onRestore: (versionId: string) => Promise<void>;
}

export function VersionsDrawer({
  open,
  versions,
  loading,
  canEdit,
  restoring,
  onClose,
  onRestore,
}: VersionsDrawerProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  if (!open) return null;

  const selected = versions.find((v) => v.id === selectedId) ?? versions[0] ?? null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/30 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-10 flex h-full w-full max-w-2xl flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#3B5BDB]" />
            <h2 className="text-sm font-bold text-slate-900">Version History</h2>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {versions.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close version history"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
            Loading version snapshots...
          </div>
        ) : versions.length === 0 ? (
          <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
            No version snapshots saved yet. Click “Save version” to record a checkpoint.
          </div>
        ) : (
          <div className="grid flex-1 grid-cols-1 overflow-hidden sm:grid-cols-5">
            {/* Version List */}
            <div className="overflow-y-auto border-b border-slate-200 sm:col-span-2 sm:border-r sm:border-b-0">
              {versions.map((v, idx) => {
                const active = selected?.id === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => setSelectedId(v.id)}
                    className={`w-full border-b border-slate-100 px-4 py-3 text-left transition ${
                      active ? "bg-indigo-50/80" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-slate-900">{v.summary}</span>
                      {idx === 0 && (
                        <span className="shrink-0 rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#3B5BDB]">
                          Latest
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Avatar user={v.author} size="xs" />
                      <span className="truncate">{v.author.name}</span>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {new Date(v.createdAt).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}{" "}
                      · {v.wordCount} words
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Preview Pane */}
            <div className="flex flex-col overflow-hidden sm:col-span-3">
              {selected && (
                <>
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-4 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900">{selected.title}</div>
                      <div className="text-[11px] text-slate-500">Snapshot preview (sanitized HTML)</div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => onRestore(selected.id)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#3B5BDB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#364FC7] disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoring ? "Restoring..." : "Restore"}
                      </button>
                    )}
                  </div>
                  <div className="ajaia-editor flex-1 overflow-y-auto p-5">
                    <div
                      className="ProseMirror !min-h-0"
                      dangerouslySetInnerHTML={{ __html: selected.contentHtml }}
                    />
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
