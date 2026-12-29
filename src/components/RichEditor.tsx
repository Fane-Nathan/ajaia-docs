import Placeholder from "@tiptap/extension-placeholder";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { documentExtensions, KeepSelectionVisible, TabStaysInText } from "../lib/extensions";
import { Toolbar } from "./Toolbar";

/** How close the cursor may get to the edges of the page: never behind the toolbar, never stuck to the bottom. */
const ROOM_AROUND_CURSOR = { top: 100, bottom: 100, left: 0, right: 0 };

interface RichEditorProps {
  /** Only read when the editor starts. To show different content, give the editor a new `key`. */
  initialHtml: string;
  editorRef: RefObject<Editor | null>;
  onChange: (html: string) => void;
  onInsertFile: () => void;
  onSaveVersion: () => void;
}

export function RichEditor({ initialHtml, editorRef, onChange, onInsertFile, onSaveVersion }: RichEditorProps) {
  const [linkOpen, setLinkOpen] = useState(false);
  const latestOnChange = useRef(onChange);
  latestOnChange.current = onChange;

  const editor = useEditor({
    extensions: [
      ...documentExtensions,
      KeepSelectionVisible,
      TabStaysInText,
      Placeholder.configure({ placeholder: "Start writing. Type # for a heading or - for a list." }),
    ],
    content: initialHtml,
    editorProps: {
      attributes: { class: "doc-text", role: "textbox", "aria-multiline": "true", "aria-label": "Document text" },
      scrollThreshold: ROOM_AROUND_CURSOR,
      scrollMargin: ROOM_AROUND_CURSOR,
    },
    onUpdate: ({ editor: changed }) => latestOnChange.current(changed.getHTML()),
  });

  useEffect(() => {
    editorRef.current = editor;
    return () => {
      editorRef.current = null;
    };
  }, [editor, editorRef]);

  if (!editor) return null;

  return (
    <div
      className="fill"
      onKeyDown={(event) => {
        if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
        event.preventDefault();
        setLinkOpen(true);
      }}
    >
      <Toolbar
        editor={editor}
        linkOpen={linkOpen}
        onLinkOpenChange={setLinkOpen}
        onInsertFile={onInsertFile}
        onSaveVersion={onSaveVersion}
      />
      <EditorContent editor={editor} className="fill" />
    </div>
  );
}
