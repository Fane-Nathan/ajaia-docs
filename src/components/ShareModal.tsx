import { useState, type FormEvent } from "react";
import { AlertCircle, ArrowRightLeft, Lock, Shield, Trash2, UserPlus, X } from "lucide-react";
import type { DocumentDetail, SharePermission, User } from "../../shared/types";
import { Avatar } from "./Avatar";

interface ShareModalProps {
  open: boolean;
  doc: DocumentDetail;
  currentUser: User;
  allUsers: User[];
  onClose: () => void;
  onShare: (email: string, permission: SharePermission) => Promise<void>;
  onRevoke: (userId: string) => Promise<void>;
  onSwitchUser: (email: string) => Promise<void>;
}

export function ShareModal({
  open,
  doc,
  currentUser,
  allUsers,
  onClose,
  onShare,
  onRevoke,
  onSwitchUser,
}: ShareModalProps) {
  const [email, setEmail] = useState("");
  const [permission, setPermission] = useState<SharePermission>("editor");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const isOwner = doc.access === "owner";
  const sharedUserIds = new Set(doc.shares.map((s) => s.userId));
  const unsharedTeammates = allUsers.filter((u) => u.id !== doc.owner.id && !sharedUserIds.has(u.id));

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      await onShare(email.trim(), permission);
      setEmail("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update sharing.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (targetEmail: string, nextPerm: SharePermission) => {
    setError(null);
    setSubmitting(true);
    try {
      await onShare(targetEmail, nextPerm);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update permission.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (userId: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await onRevoke(userId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove collaborator.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-slate-900">Share “{doc.title}”</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              {isOwner
                ? "Grant teammate edit or view-only access. Permissions are enforced server-side."
                : `Owned by ${doc.owner.name}. Only the owner can invite or revoke collaborators.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close share dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Invite Form (Owner only) */}
        {isOwner && (
          <form onSubmit={handleSubmit} className="mt-4">
            <div className="flex gap-2">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Enter teammate email (e.g. maya@ajaia.dev)"
                className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#3B5BDB] focus:outline-none"
              />
              <select
                aria-label="Permission level"
                value={permission}
                onChange={(e) => setPermission(e.target.value as SharePermission)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 focus:border-[#3B5BDB] focus:outline-none"
              >
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </select>
              <button
                type="submit"
                disabled={submitting || !email.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B5BDB] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#364FC7] disabled:opacity-50"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Share
              </button>
            </div>

            {unsharedTeammates.length > 0 && (
              <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-slate-400">Quick add:</span>
                {unsharedTeammates.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => setEmail(u.email)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition hover:border-[#3B5BDB]/50 hover:bg-indigo-50"
                  >
                    <Avatar user={u} size="xs" />
                    {u.name}
                  </button>
                ))}
              </div>
            )}
          </form>
        )}

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* People with access */}
        <div className="mt-5">
          <div className="text-[11px] font-semibold tracking-wider text-slate-500 uppercase">
            People with access
          </div>
          <div className="mt-2.5 divide-y divide-slate-100 rounded-xl border border-slate-200/80">
            {/* Owner row */}
            <div className="flex items-center justify-between px-3.5 py-2.5">
              <div className="flex items-center gap-2.5">
                <Avatar user={doc.owner} size="sm" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    {doc.owner.name}{" "}
                    {doc.owner.id === currentUser.id && (
                      <span className="font-normal text-slate-400">(you)</span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-500">{doc.owner.email}</div>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#3B5BDB]">
                <Shield className="h-3 w-3" /> Owner
              </span>
            </div>

            {/* Collaborator rows */}
            {doc.shares.length === 0 ? (
              <div className="flex items-center gap-2 px-3.5 py-3 text-xs text-slate-400">
                <Lock className="h-3.5 w-3.5" /> Private to owner — not shared with anyone yet.
              </div>
            ) : (
              doc.shares.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Avatar user={s} size="sm" />
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-slate-900">
                        {s.name}{" "}
                        {s.userId === currentUser.id && (
                          <span className="font-normal text-slate-400">(you)</span>
                        )}
                      </div>
                      <div className="truncate text-[11px] text-slate-500">{s.email}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {s.userId !== currentUser.id && (
                      <button
                        type="button"
                        onClick={async () => {
                          onClose();
                          await onSwitchUser(s.email);
                        }}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:border-[#3B5BDB]/50 hover:text-[#3B5BDB]"
                        title={`Switch active account to ${s.name} to preview their access`}
                      >
                        <ArrowRightLeft className="h-3 w-3" />
                        Test as
                      </button>
                    )}

                    {isOwner ? (
                      <>
                        <select
                          aria-label={`Permission for ${s.name}`}
                          value={s.permission}
                          disabled={submitting}
                          onChange={(e) => handleRoleChange(s.email, e.target.value as SharePermission)}
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 focus:border-[#3B5BDB] focus:outline-none"
                        >
                          <option value="editor">Can edit</option>
                          <option value="viewer">Can view</option>
                        </select>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleRevoke(s.userId)}
                          className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title={`Revoke ${s.name}'s access`}
                          aria-label={`Remove ${s.name}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </>
                    ) : (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          s.permission === "editor"
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {s.permission === "editor" ? "Can edit" : "Can view"}
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between">
          {!isOwner ? (
            <button
              type="button"
              disabled={submitting}
              onClick={() => handleRevoke(currentUser.id)}
              className="text-xs font-medium text-red-600 hover:underline"
            >
              Remove from my Shared list
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              Tip: click “Test as” to verify Editor vs Viewer enforcement.
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
