import { MAX_IMPORT_BYTES, SUPPORTED_IMPORT_EXTENSIONS } from "../../shared/types";

/** Says why a file can't be uploaded, or null if it can. The server checks again; this just answers sooner. */
export function whyNotUploadable(file: Pick<File, "name" | "size">): string | null {
  const name = file.name.toLowerCase();
  if (!SUPPORTED_IMPORT_EXTENSIONS.some((extension) => name.endsWith(extension))) {
    return name.endsWith(".doc")
      ? `“${file.name}” is in the old Word format. Save it as .docx and try again.`
      : `“${file.name}” isn't a file type we can open. Use .docx, .md or .txt.`;
  }
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (file.size > MAX_IMPORT_BYTES) return `“${file.name}” is larger than 5 MB.`;
  return null;
}
