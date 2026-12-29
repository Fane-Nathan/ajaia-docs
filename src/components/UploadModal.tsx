import { useEffect, useRef, useState, type DragEvent } from "react";
import { AlertCircle, CheckCircle2, FileText, Upload, X } from "lucide-react";
import { MAX_IMPORT_BYTES, SUPPORTED_IMPORT_EXTENSIONS } from "../../shared/types";

interface UploadModalProps {
  open: boolean;
  initialMode: "new" | "append";
  canAppendToCurrent: boolean;
  currentDocTitle: string | null;
  uploading: boolean;
  onClose: () => void;
  onUpload: (file: File, mode: "new" | "append") => Promise<void>;
}

export function UploadModal({
  open,
  initialMode,
  canAppendToCurrent,
  currentDocTitle,
  uploading,
  onClose,
  onUpload,
}: UploadModalProps) {
  const [mode, setMode] = useState<"new" | "append">(
    initialMode === "append" && canAppendToCurrent ? "append" : "new",
  );
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setMode(initialMode === "append" && canAppendToCurrent ? "append" : "new");
      setSelectedFile(null);
      setError(null);
    }
  }, [open, initialMode, canAppendToCurrent]);

  if (!open) return null;

  const validateAndSelect = (file: File | null) => {
    setError(null);
    if (!file) return;
    const dot = file.name.lastIndexOf(".");
    const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
    if (!SUPPORTED_IMPORT_EXTENSIONS.includes(ext as (typeof SUPPORTED_IMPORT_EXTENSIONS)[number])) {
      setSelectedFile(null);
      setError(`Unsupported file type "${ext || "unknown"}". Supported formats: ${SUPPORTED_IMPORT_EXTENSIONS.join(", ")}.`);
      return;
    }
    if (file.size <= 0) {
      setSelectedFile(null);
      setError("The selected file is empty.");
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      setSelectedFile(null);
      setError("File exceeds the 5 MB upload limit.");
      return;
    }
    setSelectedFile(file);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = e.dataTransfer.files?.[0] ?? null;
    validateAndSelect(dropped);
  };

  const handleSubmit = async () => {
    if (!selectedFile) return;
    setError(null);
    try {
      await onUpload(selectedFile, mode);
      setSelectedFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[1px]">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl ring-1 ring-slate-200">
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">Import Document from File</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Supported formats: <strong className="text-slate-700">.md</strong>,{" "}
              <strong className="text-slate-700">.txt</strong>, and{" "}
              <strong className="text-slate-700">.docx</strong> (up to 5 MB)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close upload modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Selector */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setMode("new")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === "new" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Create new document
          </button>
          <button
            type="button"
            disabled={!canAppendToCurrent}
            onClick={() => setMode("append")}
            title={canAppendToCurrent ? `Append into "${currentDocTitle}"` : "Open an editable document first"}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              mode === "append" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
            } disabled:cursor-not-allowed disabled:opacity-45`}
          >
            Append to current doc
          </button>
        </div>

        {mode === "append" && currentDocTitle && (
          <p className="mt-2 truncate text-xs text-slate-500">
            Will insert below a divider inside <strong className="text-slate-700">{currentDocTitle}</strong>.
          </p>
        )}

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
            dragActive
              ? "border-[#3B5BDB] bg-indigo-50/50"
              : "border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.txt,.docx,text/markdown,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="hidden"
            onChange={(e) => validateAndSelect(e.target.files?.[0] ?? null)}
          />
          {selectedFile ? (
            <>
              <CheckCircle2 className="h-8 w-8 text-emerald-600" />
              <div className="mt-2 text-sm font-semibold text-slate-900">{selectedFile.name}</div>
              <div className="mt-0.5 text-xs text-slate-500">
                {(selectedFile.size / 1024).toFixed(1)} KB · Click to choose a different file
              </div>
            </>
          ) : (
            <>
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white shadow-xs ring-1 ring-slate-200">
                <Upload className="h-5 w-5 text-[#3B5BDB]" />
              </div>
              <div className="mt-3 text-sm font-semibold text-slate-800">
                Drop a file here or click to browse
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Headings, bold, italic, underline, and lists are converted into rich text
              </div>
            </>
          )}
        </div>

        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="mt-5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
            <FileText className="h-3.5 w-3.5" /> HTML sanitized server-side
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selectedFile || uploading}
              onClick={handleSubmit}
              className="rounded-lg bg-[#3B5BDB] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#364FC7] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {uploading ? "Importing..." : mode === "new" ? "Import as New Doc" : "Insert into Doc"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
