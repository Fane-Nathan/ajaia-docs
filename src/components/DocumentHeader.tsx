import * as Menu from "@radix-ui/react-dropdown-menu";
import { Download, History, Menu as MenuIcon, UserPlus } from "lucide-react";
import type { ReactNode } from "react";
import type { DocumentDetail } from "../../shared/types";
import { api } from "../lib/api";
import { describeAccess, timeAgo } from "../lib/format";
import type { SaveState } from "../lib/useAutosave";
import { Avatar } from "./Avatar";

interface DocumentHeaderProps {
  doc: DocumentDetail | null;
  title: string;
  canEdit: boolean;
  /** An older version is on the page, so what's true of the document now doesn't apply to it. */
  previewing: boolean;
  /** A document that was just created starts with its title selected, ready to be typed over. */
  isNew: boolean;
  saveState: SaveState;
  /** Someone changed the document while this person was writing in it. */
  outdated: boolean;
  historyOpen: boolean;
  /** Without the sidebar, the button that brings it back needs room in this corner. */
  sidebarShown: boolean;
  account: ReactNode;
  onOpenSidebar: () => void;
  onTitleChange: (title: string) => void;
  onTitleDone: () => void;
  onTitleEnter: () => void;
  onRetrySave: () => void;
  onShowLatest: () => void;
  onToggleHistory: () => void;
  onShare: () => void;
}

export function DocumentHeader({
  doc,
  title,
  canEdit,
  previewing,
  isNew,
  saveState,
  outdated,
  historyOpen,
  sidebarShown,
  account,
  onOpenSidebar,
  onTitleChange,
  onTitleDone,
  onTitleEnter,
  onRetrySave,
  onShowLatest,
  onToggleHistory,
  onShare,
}: DocumentHeaderProps) {
  return (
    <header className="no-print @container shrink-0">
      <div
        className={`flex flex-wrap items-center gap-x-6 gap-y-2 px-(--edge) pt-2.5 pb-2 @4xl:flex-nowrap ${sidebarShown ? "" : "md:pl-14"}`}
      >
        <button type="button" className="icon-button -ml-2 md:hidden" onClick={onOpenSidebar} aria-label="Documents">
          <MenuIcon className="size-5" />
        </button>

        <div className="order-last min-w-0 basis-full @4xl:order-none @4xl:flex-1">
          {doc && (
            <>
              <h1 className="sr-only">{title}</h1>
              <input
                key={doc.id}
                className="title-field"
                aria-label="Document title"
                value={title}
                readOnly={!canEdit || previewing}
                maxLength={140}
                autoFocus={isNew}
                onFocus={(event) => isNew && event.target.select()}
                onChange={(event) => onTitleChange(event.target.value)}
                onBlur={onTitleDone}
                onKeyDown={(event) => event.key === "Enter" && onTitleEnter()}
              />
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-ink-soft">
                <button type="button" className="flex items-center gap-2 text-left hover:text-ink hover:underline" onClick={onShare}>
                  <span className="hidden -space-x-1 sm:flex">
                    {[doc.owner, ...doc.shares].slice(0, 4).map((person) => (
                      <Avatar key={person.email} user={person} size="xs" />
                    ))}
                  </span>
                  {describeAccess(doc)}
                </button>
                {outdated ? (
                  <span role="alert" className="font-semibold text-ink">
                    Someone else just changed this.{" "}
                    <button type="button" className="text-button" onClick={onShowLatest}>
                      Show their version
                    </button>
                  </span>
                ) : (
                  !previewing && (
                    <>
                      {canEdit ? (
                        <SaveStatus state={saveState} onRetry={onRetrySave} />
                      ) : (
                        <span className="max-sm:hidden">Last changed {timeAgo(doc.updatedAt)}</span>
                      )}
                      <span className="max-sm:hidden">
                        {doc.wordCount === 1 ? "1 word" : `${doc.wordCount.toLocaleString("en-US")} words`}
                      </span>
                      {doc.sourceFilename && <span className="max-sm:hidden">Made from {doc.sourceFilename}</span>}
                    </>
                  )
                )}
              </div>
            </>
          )}
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1">
          {doc && (
            <>
              <button
                type="button"
                className="button button-plain"
                aria-label="History"
                aria-pressed={historyOpen}
                onClick={onToggleHistory}
              >
                <History className="size-4" />
                <span className="hidden sm:inline">History</span>
              </button>
              <ExportMenu doc={doc} />
              <button type="button" className="button button-navy mx-1" onClick={onShare}>
                <UserPlus className="size-4" />
                Share
              </button>
            </>
          )}
          {account}
        </div>
      </div>
    </header>
  );
}

function SaveStatus({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === "failed") {
    return (
      <span role="alert" className="font-semibold text-danger">
        Your last changes aren’t saved.{" "}
        <button type="button" className="text-button" onClick={onRetry}>
          Try again
        </button>
      </span>
    );
  }
  return <span aria-live="polite">{state === "saved" ? "Saved" : "Saving…"}</span>;
}

function ExportMenu({ doc }: { doc: DocumentDetail }) {
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="button button-plain" aria-label="Export">
        <Download className="size-4" />
        <span className="hidden sm:inline">Export</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content className="menu w-56" align="end" sideOffset={6}>
          <Menu.Item asChild className="menu-item">
            <a href={api.exportUrl(doc.id, "md")}>Markdown (.md)</a>
          </Menu.Item>
          <Menu.Item asChild className="menu-item">
            <a href={api.exportUrl(doc.id, "html")}>Web page (.html)</a>
          </Menu.Item>
          {/* Printing freezes the page, so let the menu close first or it ends up on the paper. */}
          <Menu.Item className="menu-item" onSelect={() => window.setTimeout(() => window.print(), 150)}>
            Print or save as PDF
          </Menu.Item>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
