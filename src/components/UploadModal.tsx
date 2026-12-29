import { useState, type DragEvent } from "react";
import { SUPPORTED_IMPORT_EXTENSIONS } from "../../shared/types";
import { whyNotUploadable } from "../lib/files";
import { Dialog } from "./Dialog";

interface UploadModalProps {
  /** The document to add the file's text to, or null to make a new document from it. */
  intoTitle: string | null;
  onUpload: (file: File) => Promise<void>;
  onClose: () => void;
}

export function UploadModal({ intoTitle, onUpload, onClose }: UploadModalProps) {
  const [over, setOver] = useState(false);
  const [uploading, setUploading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const upload = async (file: File | undefined) => {
    if (!file || uploading) return;
    const problem = whyNotUploadable(file);
    setError(problem);
    if (problem) return;

    setUploading(file.name);
    try {
      await onUpload(file);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The upload didn't work. Try again.");
      setUploading(null);
    }
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    void upload(event.dataTransfer.files[0]);
  };

  return (
    <Dialog title={intoTitle === null ? "Upload a file" : `Insert a file into “${intoTitle}”`} onClose={onClose}>
      <p>
        {intoTitle === null
          ? "It becomes a new document you can edit here. Only you can open it until you share it."
          : "Its text goes at the end of the document. History keeps a copy from before, in case you change your mind."}
      </p>

      <div
        className="dropzone mt-5"
        data-over={over}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        {uploading ? (
          <p role="status" className="py-1.5 font-semibold wrap-anywhere">
            Uploading {uploading}…
          </p>
        ) : (
          <>
            <label className="button button-navy cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue">
              Choose a file
              <input
                type="file"
                data-focus-first
                className="sr-only"
                accept={SUPPORTED_IMPORT_EXTENSIONS.join(",")}
                onChange={(event) => {
                  void upload(event.target.files?.[0]);
                  // Lets the same file be picked again after fixing it.
                  event.target.value = "";
                }}
              />
            </label>
            <p>or drop it here</p>
          </>
        )}
      </div>

      {error && (
        <p role="alert" className="mt-4 font-medium text-danger">
          {error}
        </p>
      )}

      <p className="mt-5 text-ink-soft">
        <strong className="text-ink">Word (.docx), Markdown (.md) or plain text (.txt), 5 MB at most.</strong> Headings,
        lists, links, bold, italic and underline carry over. Images and table layout don’t.
      </p>
    </Dialog>
  );
}
