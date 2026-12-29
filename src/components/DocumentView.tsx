import { EditorContent, useEditor } from "@tiptap/react";
import { documentExtensions } from "../lib/extensions";

/**
 * Shows a document, or an older version of one, without letting it be changed.
 *
 * The HTML goes through the editor instead of straight into the page, because the editor only builds elements it
 * knows. A script, or an image carrying one, has nothing to become.
 */
export function DocumentView({ html }: { html: string }) {
  const editor = useEditor(
    {
      extensions: documentExtensions,
      content: html,
      editable: false,
      editorProps: { attributes: { class: "doc-text" } },
    },
    [html],
  );

  return <EditorContent editor={editor} className="fill" />;
}
