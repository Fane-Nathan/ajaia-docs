import { useEffect, useRef } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import Placeholder from "@tiptap/extension-placeholder";
import {
  Bold,
  Code,
  FilePlus2,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Save,
  Strikethrough,
  Underline as UnderlineIcon,
  Undo2,
} from "lucide-react";

interface RichEditorProps {
  docId: string;
  contentHtml: string;
  contentRevision: number;
  canEdit: boolean;
  saving: boolean;
  onChange: (html: string) => void;
  onSaveSnapshot: () => void;
  onOpenInsertFile: () => void;
}

interface ToolbarButtonProps {
  active?: boolean;
  disabled?: boolean;
  title: string;
  onClick: () => void;
  children: React.ReactNode;
}

function ToolbarButton({ active, disabled, title, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-md text-sm transition ${
        active
          ? "bg-indigo-100 text-[#3B5BDB]"
          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
      } disabled:cursor-not-allowed disabled:opacity-40`}
    >
      {children}
    </button>
  );
}

export function RichEditor({
  docId,
  contentHtml,
  contentRevision,
  canEdit,
  saving,
  onChange,
  onSaveSnapshot,
  onOpenInsertFile,
}: RichEditorProps) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const syncedKeyRef = useRef<string>(`${docId}:${contentRevision}`);
  const suppressUpdateRef = useRef(false);
  const lastSavedHtmlRef = useRef<string>(contentHtml);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
      }),
      Underline,
      Placeholder.configure({
        placeholder: "Start writing, use Markdown shortcuts (# Heading, - List), or import a file...",
      }),
    ],
    content: contentHtml,
    editable: canEdit,
    onCreate: ({ editor: ed }) => {
      lastSavedHtmlRef.current = ed.getHTML();
    },
    onUpdate: ({ editor: ed }) => {
      if (suppressUpdateRef.current) return;
      const html = ed.getHTML();
      if (html === lastSavedHtmlRef.current) return;
      lastSavedHtmlRef.current = html;
      onChangeRef.current(html);
    },
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(canEdit);
  }, [editor, canEdit]);

  useEffect(() => {
    if (!editor) return;
    const key = `${docId}:${contentRevision}`;
    if (syncedKeyRef.current !== key) {
      syncedKeyRef.current = key;
      suppressUpdateRef.current = true;
      try {
        if (editor.getHTML() !== contentHtml) {
          editor.commands.setContent(contentHtml, false);
        }
        lastSavedHtmlRef.current = editor.getHTML();
      } finally {
        suppressUpdateRef.current = false;
      }
    }
  }, [editor, docId, contentHtml, contentRevision]);

  const currentBlock = editor?.isActive("heading", { level: 1 })
    ? "h1"
    : editor?.isActive("heading", { level: 2 })
      ? "h2"
      : editor?.isActive("heading", { level: 3 })
        ? "h3"
        : "p";

  const handleBlockChange = (value: string) => {
    if (!editor) return;
    const chain = editor.chain().focus();
    if (value === "h1") chain.setHeading({ level: 1 }).run();
    else if (value === "h2") chain.setHeading({ level: 2 }).run();
    else if (value === "h3") chain.setHeading({ level: 3 }).run();
    else chain.setParagraph().run();
  };

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Rich-Text Toolbar */}
      {canEdit && editor && (
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 bg-white/95 px-4 py-2 backdrop-blur-xs">
          <div className="flex flex-wrap items-center gap-0.5">
            <ToolbarButton
              title="Undo (Ctrl+Z)"
              disabled={!editor.can().undo()}
              onClick={() => editor.chain().focus().undo().run()}
            >
              <Undo2 className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Redo (Ctrl+Y)"
              disabled={!editor.can().redo()}
              onClick={() => editor.chain().focus().redo().run()}
            >
              <Redo2 className="h-4 w-4" />
            </ToolbarButton>

            <span className="mx-1.5 h-5 w-px bg-slate-200" />

            <select
              aria-label="Text style"
              value={currentBlock}
              onChange={(e) => handleBlockChange(e.target.value)}
              className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 hover:border-slate-300 focus:border-[#3B5BDB] focus:outline-none"
            >
              <option value="p">Normal text</option>
              <option value="h1">Heading 1</option>
              <option value="h2">Heading 2</option>
              <option value="h3">Heading 3</option>
            </select>

            <span className="mx-1.5 h-5 w-px bg-slate-200" />

            <ToolbarButton
              title="Heading 1"
              active={editor.isActive("heading", { level: 1 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
            >
              <Heading1 className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Heading 2"
              active={editor.isActive("heading", { level: 2 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
            >
              <Heading2 className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Heading 3"
              active={editor.isActive("heading", { level: 3 })}
              onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
            >
              <Heading3 className="h-4 w-4" />
            </ToolbarButton>

            <span className="mx-1.5 h-5 w-px bg-slate-200" />

            <ToolbarButton
              title="Bold (Ctrl+B)"
              active={editor.isActive("bold")}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Italic (Ctrl+I)"
              active={editor.isActive("italic")}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Underline (Ctrl+U)"
              active={editor.isActive("underline")}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <UnderlineIcon className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Strikethrough"
              active={editor.isActive("strike")}
              onClick={() => editor.chain().focus().toggleStrike().run()}
            >
              <Strikethrough className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Inline code"
              active={editor.isActive("code")}
              onClick={() => editor.chain().focus().toggleCode().run()}
            >
              <Code className="h-4 w-4" />
            </ToolbarButton>

            <span className="mx-1.5 h-5 w-px bg-slate-200" />

            <ToolbarButton
              title="Bulleted list"
              active={editor.isActive("bulletList")}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              <List className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Numbered list"
              active={editor.isActive("orderedList")}
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
            >
              <ListOrdered className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Blockquote"
              active={editor.isActive("blockquote")}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
              <Quote className="h-4 w-4" />
            </ToolbarButton>
            <ToolbarButton
              title="Horizontal divider"
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
            >
              <Minus className="h-4 w-4" />
            </ToolbarButton>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenInsertFile}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              title="Import a .md, .txt, or .docx file into this document"
            >
              <FilePlus2 className="h-3.5 w-3.5 text-[#3B5BDB]" />
              <span className="hidden sm:inline">Insert file</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onSaveSnapshot}
              className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800 disabled:opacity-50"
              title="Save and record a version snapshot (Ctrl+S)"
            >
              <Save className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Save version</span>
            </button>
          </div>
        </div>
      )}

      {/* Document Paper Canvas */}
      <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8 sm:py-8">
        <div className="print-paper ajaia-editor mx-auto min-h-[680px] w-full max-w-[816px] rounded-xl bg-white px-6 py-8 shadow-xs ring-1 ring-slate-200/80 sm:px-14 sm:py-12">
          <EditorContent editor={editor} />
        </div>
      </div>
    </div>
  );
}
