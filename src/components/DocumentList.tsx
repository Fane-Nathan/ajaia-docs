import { Plus, Search, Trash2, Upload, X } from "lucide-react";
import type { MouseEvent } from "react";
import type { DocumentsListResponse, DocumentSummary } from "../../shared/types";
import { firstName, timeAgo } from "../lib/format";
import { documentPath } from "../lib/route";
import { Avatar } from "./Avatar";

interface DocumentListProps {
  /** null until the first load finishes. */
  documents: DocumentsListResponse | null;
  activeId: string | null;
  search: string;
  onSearch: (search: string) => void;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onUpload: () => void;
  onDelete: (doc: DocumentSummary) => void;
}

export function DocumentList({
  documents,
  activeId,
  search,
  onSearch,
  onOpen,
  onCreate,
  onUpload,
  onDelete,
}: DocumentListProps) {
  return (
    <>
      <div className="grid grid-cols-[1fr_auto] gap-2 px-4">
        <button type="button" className="button button-sky gap-1.5 px-2.5" onClick={onCreate}>
          <Plus className="size-4" />
          New document
        </button>
        <button type="button" className="button gap-1.5 bg-navy-soft px-2.5 text-white hover:bg-blue" onClick={onUpload}>
          <Upload className="size-4" />
          Upload file
        </button>
      </div>

      <label className="relative mx-4 mt-3 block">
        <span className="sr-only">Search your documents</span>
        <Search className="pointer-events-none absolute top-2.5 left-3 size-4 text-sky-mid" />
        <input
          type="text"
          className="h-9 w-full rounded-sm bg-navy-soft pr-9 pl-9 text-white placeholder:text-sky-mid"
          placeholder="Search titles and text"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
        {search && (
          <button
            type="button"
            className="absolute top-0.5 right-0.5 inline-flex size-8 items-center justify-center rounded-sm"
            onClick={() => onSearch("")}
            aria-label="Clear search"
          >
            <X className="size-4" />
          </button>
        )}
      </label>

      <nav className="sidebar-scroll" aria-label="Your documents" aria-busy={!documents}>
        <h2 className="sidebar-heading">My documents</h2>
        {documents?.owned.map((doc) => (
          <Tab key={doc.id} doc={doc} active={doc.id === activeId} onOpen={onOpen} onDelete={onDelete}>
            {doc.shareCount === 0 ? "Only you" : `Shared with ${doc.shareCount}`}
          </Tab>
        ))}
        {documents?.owned.length === 0 && (
          <Empty>{search ? "None of yours match." : "Documents you create or upload go here."}</Empty>
        )}

        <h2 className="sidebar-heading">Shared with me</h2>
        {documents?.shared.map((doc) => (
          <Tab key={doc.id} doc={doc} active={doc.id === activeId} onOpen={onOpen}>
            <Avatar user={doc.owner} size="xs" />
            {firstName(doc.owner.name)}’s, {doc.access === "editor" ? "can edit" : "view only"}
          </Tab>
        ))}
        {documents?.shared.length === 0 && (
          <Empty>{search ? "No shared documents match." : "Nobody has shared a document with you yet."}</Empty>
        )}
      </nav>

      <p className="px-5 py-4 text-[0.8125rem] text-sky-mid/80">
        Uploads can be .docx, .md or .txt files, 5 MB at most.
        <span className="max-md:hidden"> You can also drop one anywhere on this page.</span>
      </p>
    </>
  );
}

interface TabProps {
  doc: DocumentSummary;
  active: boolean;
  onOpen: (id: string) => void;
  onDelete?: (doc: DocumentSummary) => void;
  children: React.ReactNode;
}

function Tab({ doc, active, onOpen, onDelete, children }: TabProps) {
  const follow = (event: MouseEvent) => {
    // Leave "open in a new tab" to the browser.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    onOpen(doc.id);
  };

  return (
    <div className="tab" data-active={active}>
      <a href={documentPath(doc.id)} className="tab-target" aria-current={active ? "page" : undefined} onClick={follow}>
        <span className="line-clamp-2 leading-snug font-semibold">{doc.title}</span>
        <span className="tab-meta">
          {children}
          <time className="ml-auto pl-2 whitespace-nowrap" dateTime={doc.updatedAt}>
            {timeAgo(doc.updatedAt)}
          </time>
        </span>
      </a>
      {onDelete && (
        <button type="button" className="tab-delete" onClick={() => onDelete(doc)} aria-label={`Delete ${doc.title}`}>
          <Trash2 className="size-4" />
        </button>
      )}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="px-5 text-sky-mid/80">{children}</p>;
}
