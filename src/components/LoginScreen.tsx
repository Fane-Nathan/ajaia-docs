import { useState, type FormEvent } from "react";
import type { User } from "../../shared/types";
import { Avatar } from "./Avatar";
import { Logo } from "./Logo";

interface LoginScreenProps {
  users: User[];
  error: string | null;
  onSignIn: (account: { email: string; name?: string; roleTitle?: string }) => Promise<void>;
}

/** What each seeded account is good for trying. Accounts people add themselves show their role instead. */
const TRY_AS: Record<string, string> = {
  "felix@ajaia.dev": "Owns the product brief. Maya can edit it, Alex can only read it.",
  "maya@ajaia.dev": "Can edit Felix’s brief, and shares a document of her own.",
  "alex@ajaia.dev": "Can read what the others share, but not change it.",
};

export function LoginScreen({ users, error, onSignIn }: LoginScreenProps) {
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const signIn = async (account: Parameters<LoginScreenProps["onSignIn"]>[0]) => {
    setBusy(true);
    await onSignIn(account);
    setBusy(false);
  };

  const addAccount = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const read = (name: string) => String(fields.get(name) ?? "").trim();
    void signIn({ email: read("email"), name: read("name"), roleTitle: read("roleTitle") || undefined });
  };

  return (
    <main className="grid min-h-screen bg-navy text-white lg:grid-cols-2">
      <div className="flex flex-col gap-12 px-6 py-8 sm:px-12 lg:sticky lg:top-0 lg:h-screen lg:px-16 lg:py-14">
        <p className="flex items-center gap-3 text-xl font-bold">
          <Logo className="size-8" />
          Ajaia Docs
        </p>
        <div className="my-auto">
          <h1 className="max-w-lg text-4xl leading-[1.08] font-bold tracking-tight text-balance sm:text-5xl">
            Write it, share it, and choose who can change it.
          </h1>
          <p className="mt-5 max-w-md text-base text-sky-mid">
            This is a demo, so there are no passwords. Pick an account to see the same workspace through that person’s
            eyes, and switch whenever you like.
          </p>
        </div>
      </div>

      <div className="flex flex-col justify-center bg-desk px-6 py-10 text-ink sm:px-12 lg:px-16">
        <div className="w-full max-w-lg">
          {error && (
            <p role="alert" className="mb-5 font-semibold text-danger">
              {error}
            </p>
          )}

          {/* Visitors can add accounts, so the list may get long. The way to add one stays in view. */}
          <ul className="-m-1 max-h-[60vh] space-y-3 overflow-y-auto p-1">
            {users.map((person) => (
              <li key={person.id}>
                <button
                  type="button"
                  className="flex w-full items-center gap-4 rounded-sm bg-white p-4 text-left outline-line hover:outline-2 hover:outline-blue disabled:opacity-60"
                  disabled={busy}
                  onClick={() => void signIn({ email: person.email })}
                >
                  <Avatar user={person} size="md" />
                  <span className="min-w-0">
                    <span className="block text-base font-bold">{person.name}</span>
                    <span className="block text-ink-soft">{TRY_AS[person.email] ?? person.roleTitle}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          {adding ? (
            <form className="mt-6 grid gap-4 sm:grid-cols-2" onSubmit={addAccount}>
              <TextField label="Name" name="name" minLength={2} maxLength={80} required autoFocus />
              <TextField label="Role (optional)" name="roleTitle" maxLength={60} />
              <div className="sm:col-span-2">
                <TextField label="Email" name="email" type="email" required />
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <button type="submit" className="button button-navy" disabled={busy}>
                  Add and sign in
                </button>
                <button type="button" className="button button-plain" onClick={() => setAdding(false)}>
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <button type="button" className="text-button mt-6" onClick={() => setAdding(true)}>
              Add another account
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

function TextField({ label, ...input }: { label: string } & React.ComponentProps<"input">) {
  return (
    <label className="block font-semibold">
      {label}
      <input className="field mt-1.5 font-normal" {...input} />
    </label>
  );
}
