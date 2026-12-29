import { useCallback, useEffect, useRef, useState } from "react";
import type { SessionResponse } from "../shared/types";
import { LoginScreen } from "./components/LoginScreen";
import { Toasts, type Toast } from "./components/Toasts";
import { Workspace } from "./components/Workspace";
import { api } from "./lib/api";
import { showInAddressBar } from "./lib/route";

/** Set after signing out on purpose, so the page doesn't sign straight back in. */
const SIGNED_OUT_KEY = "ajaia_explicit_logout";
const FIRST_ACCOUNT = "felix@ajaia.dev";

export function App() {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const otherTabs = useRef<BroadcastChannel | null>(null);

  const notify = useCallback((message: string, kind: Toast["kind"] = "info") => {
    const id = ++toastId.current;
    setToasts((shown) => [...shown.slice(-2), { id, kind, message }]);
    window.setTimeout(() => setToasts((shown) => shown.filter((toast) => toast.id !== id)), 4500);
  }, []);

  const loadSession = useCallback(async () => {
    setError(null);
    try {
      let next = await api.getSession();
      if (!next.user && !window.localStorage.getItem(SIGNED_OUT_KEY)) {
        // First visit: go straight to a document instead of making people sign in to a demo.
        next = await api.login({ email: FIRST_ACCOUNT });
      }
      setSession(next);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Ajaia Docs couldn't be reached.");
    }
  }, []);

  useEffect(() => {
    void loadSession();
    // Tabs share one sign-in cookie, so when one of them switches account, the others have to follow.
    const channel = new BroadcastChannel("ajaia-session");
    channel.onmessage = () => void loadSession();
    otherTabs.current = channel;
    return () => channel.close();
  }, [loadSession]);

  const signIn = useCallback(async (account: Parameters<typeof api.login>[0]) => {
    setError(null);
    try {
      const next = await api.login(account);
      window.localStorage.removeItem(SIGNED_OUT_KEY);
      setSession(next);
      otherTabs.current?.postMessage("changed");
    } catch (problem) {
      const message = problem instanceof Error ? problem.message : "Signing in didn't work. Try again.";
      setError(message);
      notify(message, "error");
    }
  }, [notify]);

  const signOut = useCallback(async () => {
    try {
      await api.logout();
    } catch {
      notify("You're still signed in, because the server couldn't be reached.", "error");
      return;
    }
    window.localStorage.setItem(SIGNED_OUT_KEY, "1");
    showInAddressBar(null, "replace");
    setSession((current) => current && { ...current, user: null });
    otherTabs.current?.postMessage("changed");
  }, [notify]);

  return (
    <>
      {session?.user ? (
        // A new key per account means nothing one person had open can leak into another's workspace.
        <Workspace
          key={session.user.id}
          user={session.user}
          users={session.users}
          notify={notify}
          onSwitchAccount={(email) => signIn({ email })}
          onSignOut={signOut}
          onReloadSession={loadSession}
        />
      ) : session ? (
        <LoginScreen users={session.users} error={error} onSignIn={signIn} />
      ) : error ? (
        <main className="grid min-h-screen place-content-center gap-4 p-6 text-center">
          <h1 className="text-2xl font-bold">Ajaia Docs didn’t load</h1>
          <p>{error}</p>
          <button type="button" className="button button-navy mx-auto" onClick={() => void loadSession()}>
            Try again
          </button>
        </main>
      ) : null}
      <Toasts toasts={toasts} />
    </>
  );
}
