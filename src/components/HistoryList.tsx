import { X } from "lucide-react";
import type { DocumentVersion } from "../../shared/types";
import { clock, dayLabel, firstName } from "../lib/format";

interface HistoryListProps {
  title: string;
  /** null while loading. */
  versions: DocumentVersion[] | null;
  /** null means the document as it is now. */
  selectedId: string | null;
  onSelect: (versionId: string | null) => void;
  onClose: () => void;
}

/** Takes the document list's place in the sidebar: pick a version there and it opens on the page, like a document. */
export function HistoryList({ title, versions, selectedId, onSelect, onClose }: HistoryListProps) {
  const days = new Map<string, DocumentVersion[]>();
  for (const version of versions ?? []) {
    const day = dayLabel(version.createdAt);
    days.set(day, [...(days.get(day) ?? []), version]);
  }

  return (
    <>
      <div className="px-4">
        <button type="button" className="button w-full justify-start bg-navy-soft text-white hover:bg-blue" onClick={onClose}>
          <X className="size-4" />
          Close history
        </button>
        <h2 className="mt-5 line-clamp-2 px-1 text-base leading-snug font-bold text-white">History of {title}</h2>
      </div>

      <div className="sidebar-scroll pt-4" aria-busy={!versions}>
        <div className="tab" data-active={selectedId === null}>
          <button
            type="button"
            className="tab-target"
            aria-current={selectedId === null || undefined}
            onClick={() => onSelect(null)}
          >
            <span className="font-semibold">The document as it is now</span>
          </button>
        </div>

        {[...days].map(([day, saved]) => (
          <section key={day}>
            <h3 className="sidebar-heading">{day}</h3>
            {saved.map((version) => (
              <div key={version.id} className="tab" data-active={selectedId === version.id}>
                <button
                  type="button"
                  className="tab-target"
                  aria-current={selectedId === version.id || undefined}
                  onClick={() => onSelect(version.id)}
                >
                  <span className="line-clamp-2 leading-snug font-semibold">{version.summary}</span>
                  <span className="tab-meta">
                    {clock(version.createdAt)}, {firstName(version.author.name)}
                    <span className="ml-auto pl-2 whitespace-nowrap">{countWords(version.wordCount)}</span>
                  </span>
                </button>
              </div>
            ))}
          </section>
        ))}
      </div>

      <p className="px-5 py-4 text-[0.8125rem] text-sky-mid/80">
        Use “Save version” above the page, or Ctrl+S, to keep a copy you can come back to.
      </p>
    </>
  );
}

function countWords(count: number): string {
  return count === 1 ? "1 word" : `${count} words`;
}
