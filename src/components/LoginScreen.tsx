import { useState, type FormEvent } from "react";
import { ArrowRight, FileText, ShieldCheck, Upload, Users } from "lucide-react";
import type { User } from "../../shared/types";
import { Avatar } from "./Avatar";

interface LoginScreenProps {
  users: User[];
  loading: boolean;
  error: string | null;
  onSelectUser: (email: string) => Promise<void>;
  onCreateUser: (email: string, name: string, roleTitle: string) => Promise<void>;
}

export function LoginScreen({
  users,
  loading,
  error,
  onSelectUser,
  onCreateUser,
}: LoginScreenProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [roleTitle, setRoleTitle] = useState("Product Team");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !name.trim()) return;
    await onCreateUser(email.trim(), name.trim(), roleTitle.trim());
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-slate-50 via-[#F7F8FA] to-indigo-50/50 p-6">
      <div className="w-full max-w-lg rounded-2xl bg-white p-8 shadow-lg ring-1 ring-slate-200/80">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3B5BDB] text-white shadow-sm">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">Ajaia Docs</h1>
            <p className="text-sm text-slate-500">Lightweight collaborative document workspace</p>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2.5 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 shrink-0 text-[#3B5BDB]" />
            <span>Rich-text + versions</span>
          </div>
          <div className="flex items-center gap-2">
            <Upload className="h-4 w-4 shrink-0 text-[#3B5BDB]" />
            <span>.md, .txt, .docx import</span>
          </div>
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0 text-[#3B5BDB]" />
            <span>Owner / Editor / Viewer</span>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="mt-6">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Demo Team Accounts
            </h2>
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5" /> Signed cookie session
            </span>
          </div>
          <div className="mt-3 space-y-2">
            {users.map((u) => (
              <button
                key={u.id}
                type="button"
                disabled={loading}
                onClick={() => onSelectUser(u.email)}
                className="group flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-left transition hover:border-[#3B5BDB]/50 hover:bg-indigo-50/30 disabled:opacity-50"
              >
                <div className="flex items-center gap-3">
                  <Avatar user={u} size="md" />
                  <div>
                    <div className="font-semibold text-slate-900">{u.name}</div>
                    <div className="text-xs text-slate-500">
                      {u.email} · {u.roleTitle}
                    </div>
                  </div>
                </div>
                <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-[#3B5BDB]" />
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 border-t border-slate-100 pt-5">
          {!showCreate ? (
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="text-sm font-medium text-[#3B5BDB] hover:underline"
            >
              + Create another workspace user to test sharing
            </button>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
                New Workspace Account
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  required
                  placeholder="Display name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#3B5BDB] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder="Role (e.g. Designer)"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#3B5BDB] focus:outline-none"
                />
              </div>
              <input
                type="email"
                required
                placeholder="teammate@ajaia.dev"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-[#3B5BDB] focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="rounded-lg bg-[#3B5BDB] px-4 py-1.5 text-sm font-medium text-white hover:bg-[#364FC7] disabled:opacity-50"
                >
                  Create &amp; Sign In
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
