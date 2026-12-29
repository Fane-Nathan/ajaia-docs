import { Link2 } from "lucide-react";
import { useState } from "react";
import type { DocumentDetail, SharePermission, User } from "../../shared/types";
import { firstName } from "../lib/format";
import { Avatar } from "./Avatar";
import { Dialog } from "./Dialog";

type Access = SharePermission | "none";

interface ShareModalProps {
  doc: DocumentDetail;
  currentUser: User;
  users: User[];
  onShare: (email: string, permission: SharePermission) => Promise<void>;
  onRevoke: (userId: string) => Promise<void>;
  onLeave: () => void;
  onSwitchAccount: (email: string) => void;
  onCopyLink: () => void;
  onClose: () => void;
}

/** Everyone in the workspace with their access to this document, so nobody has to remember who was invited. */
export function ShareModal(props: ShareModalProps) {
  const { doc, currentUser, users, onLeave, onSwitchAccount, onCopyLink, onClose } = props;
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOwner = doc.access === "owner";
  const accessOf = (person: User): Access =>
    doc.shares.find((share) => share.userId === person.id)?.permission ?? "none";

  const wanted = search.trim().toLowerCase();
  const others = users.filter((person) => person.id !== doc.owner.id);
  const listed = (isOwner ? others : others.filter((person) => accessOf(person) !== "none"))
    .filter((person) => `${person.name} ${person.email}`.toLowerCase().includes(wanted))
    .sort((a, b) => Number(accessOf(a) === "none") - Number(accessOf(b) === "none"));

  const attempt = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const changeAccess = (person: Pick<User, "id" | "email">, access: Access) =>
    attempt(() => (access === "none" ? props.onRevoke(person.id) : props.onShare(person.email, access)));

  return (
    <Dialog title={isOwner ? `Share “${doc.title}”` : `Who can open “${doc.title}”`} onClose={onClose}>
      {isOwner && (
        <input
          className="field"
          aria-label="Find someone by name or email"
          placeholder="Find someone by name or email"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setError(null);
          }}
          data-focus-first
        />
      )}

      {error && (
        <p role="alert" className="mt-3 font-medium text-danger">
          {error}
        </p>
      )}

      <ul className="-mx-2 mt-3 max-h-80 overflow-y-auto px-2">
        {!wanted && (
          <PersonRow person={doc.owner} note={doc.owner.id === currentUser.id ? "you" : undefined}>
            <span className="font-medium">Owner</span>
          </PersonRow>
        )}
        {listed.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            note={person.id === currentUser.id ? "you" : undefined}
            onSwitch={
              person.id !== currentUser.id && accessOf(person) !== "none"
                ? () => onSwitchAccount(person.email)
                : undefined
            }
          >
            {isOwner ? (
              <AccessPicker
                name={person.name}
                value={accessOf(person)}
                disabled={busy}
                onChange={(access) => void changeAccess(person, access)}
              />
            ) : (
              <span className="font-medium">{accessOf(person) === "editor" ? "Can edit" : "Can view"}</span>
            )}
          </PersonRow>
        ))}
      </ul>

      {/* The list may be out of date, so an address that isn't on it still goes to the server to decide. */}
      {isOwner && listed.length === 0 && (
        <div className="mt-1">
          <p>Nobody here matches “{search.trim()}”.</p>
          {wanted.includes("@") && (
            <div className="mt-3 flex gap-2">
              {(["viewer", "editor"] as const).map((permission) => (
                <button
                  key={permission}
                  type="button"
                  className="button button-sky"
                  disabled={busy}
                  onClick={() => void attempt(() => props.onShare(search.trim(), permission).then(() => setSearch("")))}
                >
                  Invite to {permission === "editor" ? "edit" : "view"}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-5">
        <div className="flex items-center gap-3">
          <button type="button" className="button button-sky" onClick={onCopyLink}>
            <Link2 className="size-4" />
            Copy link
          </button>
          <span className="text-ink-soft">Opens only for people with access.</span>
        </div>
        {!isOwner && (
          <button type="button" className="text-button text-danger" onClick={onLeave}>
            Leave this document
          </button>
        )}
      </div>
    </Dialog>
  );
}

interface PersonRowProps {
  person: Pick<User, "name" | "email" | "avatarColor">;
  note?: string;
  onSwitch?: () => void;
  children: React.ReactNode;
}

function PersonRow({ person, note, onSwitch, children }: PersonRowProps) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2.5">
      <Avatar user={person} size="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold">
          {person.name}
          {note && <span className="font-normal text-ink-soft"> ({note})</span>}
        </p>
        <p className="truncate text-[0.8125rem] text-ink-soft">
          {person.email}
          {onSwitch && (
            <>
              {" · "}
              <button type="button" className="text-button text-ink" onClick={onSwitch}>
                Test as {firstName(person.name)}
              </button>
            </>
          )}
        </p>
      </div>
      {children}
    </li>
  );
}

const CHOICES: { value: Access; label: string }[] = [
  { value: "none", label: "No access" },
  { value: "viewer", label: "Can view" },
  { value: "editor", label: "Can edit" },
];

interface AccessPickerProps {
  name: string;
  value: Access;
  disabled: boolean;
  onChange: (access: Access) => void;
}

function AccessPicker({ name, value, disabled, onChange }: AccessPickerProps) {
  return (
    <fieldset className="segments" disabled={disabled}>
      <legend className="sr-only">What {name} can do</legend>
      {CHOICES.map((choice) => (
        <label key={choice.value}>
          <input
            type="radio"
            className="sr-only"
            name={`access-${name}`}
            checked={value === choice.value}
            onChange={() => onChange(choice.value)}
          />
          {choice.label}
        </label>
      ))}
    </fieldset>
  );
}
