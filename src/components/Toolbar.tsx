import * as Menu from "@radix-ui/react-dropdown-menu";
import type { ChainedCommands, Editor } from "@tiptap/react";
import {
  BookmarkPlus,
  ChevronDown,
  Code,
  FilePlus2,
  Link2,
  List,
  ListOrdered,
  Minus,
  Redo2,
  TextQuote,
  Undo2,
} from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { toLink } from "../lib/links";

interface ToolbarProps {
  editor: Editor;
  linkOpen: boolean;
  onLinkOpenChange: (open: boolean) => void;
  onInsertFile: () => void;
  onSaveVersion: () => void;
}

export function Toolbar({ editor, linkOpen, onLinkOpenChange, onInsertFile, onSaveVersion }: ToolbarProps) {
  const run = (command: (chain: ChainedCommands) => ChainedCommands) => () => command(editor.chain().focus()).run();

  return (
    <div className="strip no-print">
      <div className="toolbar" role="toolbar" aria-label="Formatting">
        <Tool label="Undo" keys="Ctrl+Z" disabled={!editor.can().undo()} onClick={run((c) => c.undo())}>
          <Undo2 />
        </Tool>
        <Tool label="Redo" keys="Ctrl+Y" disabled={!editor.can().redo()} onClick={run((c) => c.redo())}>
          <Redo2 />
        </Tool>
        <Divider />
        <StyleMenu editor={editor} />
        <Divider />
        <Tool label="Bold" keys="Ctrl+B" active={editor.isActive("bold")} onClick={run((c) => c.toggleBold())}>
          <span className="glyph font-extrabold">B</span>
        </Tool>
        <Tool label="Italic" keys="Ctrl+I" active={editor.isActive("italic")} onClick={run((c) => c.toggleItalic())}>
          <span className="glyph italic">I</span>
        </Tool>
        <Tool
          label="Underline"
          keys="Ctrl+U"
          active={editor.isActive("underline")}
          onClick={run((c) => c.toggleUnderline())}
        >
          <span className="glyph underline underline-offset-2">U</span>
        </Tool>
        <Tool label="Strikethrough" active={editor.isActive("strike")} onClick={run((c) => c.toggleStrike())}>
          <span className="glyph line-through">S</span>
        </Tool>
        <Tool label="Link" keys="Ctrl+K" active={editor.isActive("link")} onClick={() => onLinkOpenChange(!linkOpen)}>
          <Link2 />
        </Tool>
        <Tool label="Code" active={editor.isActive("code")} onClick={run((c) => c.toggleCode())}>
          <Code />
        </Tool>
        <Divider />
        <Tool label="Bulleted list" active={editor.isActive("bulletList")} onClick={run((c) => c.toggleBulletList())}>
          <List />
        </Tool>
        <Tool
          label="Numbered list"
          active={editor.isActive("orderedList")}
          onClick={run((c) => c.toggleOrderedList())}
        >
          <ListOrdered />
        </Tool>
        <Tool label="Quote" active={editor.isActive("blockquote")} onClick={run((c) => c.toggleBlockquote())}>
          <TextQuote />
        </Tool>
        <Tool label="Line across the page" onClick={run((c) => c.setHorizontalRule())}>
          <Minus />
        </Tool>

        <div className="tips-from-right ml-auto flex">
          <button
            type="button"
            className="tool tool-text"
            onClick={onInsertFile}
            aria-label="Insert file"
            data-tip="Add a file’s text at the end"
          >
            <FilePlus2 />
            <span className="hidden @4xl:inline">Insert file</span>
          </button>
          <button
            type="button"
            className="tool tool-text"
            onClick={onSaveVersion}
            aria-label="Save version"
            data-tip="Keep a copy in History (Ctrl+S)"
          >
            <BookmarkPlus />
            <span className="hidden @4xl:inline">Save version</span>
          </button>
        </div>
      </div>
      {linkOpen && <LinkForm editor={editor} onDone={() => onLinkOpenChange(false)} />}
    </div>
  );
}

interface ToolProps {
  label: string;
  keys?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}

function Tool({ label, keys, active, disabled, onClick, children }: ToolProps) {
  return (
    <button
      type="button"
      className="tool"
      aria-label={label}
      aria-pressed={active}
      data-tip={keys ? `${label} (${keys})` : label}
      disabled={disabled}
      // Without this, pressing a button takes focus and the selected text stops looking selected.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px shrink-0 bg-line" />;
}

const STYLES = [
  { name: "Normal text", level: null, look: "text-base" },
  { name: "Heading 1", level: 1, look: "text-2xl font-bold" },
  { name: "Heading 2", level: 2, look: "text-xl font-bold" },
  { name: "Heading 3", level: 3, look: "text-base font-bold" },
] as const;

function StyleMenu({ editor }: { editor: Editor }) {
  const current = STYLES.find(({ level }) => level && editor.isActive("heading", { level })) ?? STYLES[0];
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger className="tool tool-text w-30 justify-between" aria-label={`Text style: ${current.name}`}>
        {current.name}
        <ChevronDown />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          className="menu w-52"
          align="start"
          sideOffset={6}
          onCloseAutoFocus={(event) => {
            // Go back to the text rather than to this button, so typing carries on in the new style.
            event.preventDefault();
            editor.commands.focus();
          }}
        >
          {STYLES.map(({ name, level, look }) => (
            <Menu.Item
              key={name}
              className="menu-item"
              onSelect={() =>
                level ? editor.chain().setHeading({ level }).run() : editor.chain().setParagraph().run()
              }
            >
              <span className={`font-doc leading-tight ${look}`}>{name}</span>
            </Menu.Item>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}

function LinkForm({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const existing = editor.getAttributes("link").href as string | undefined;
  const [address, setAddress] = useState(existing ?? "");
  const [invalid, setInvalid] = useState(false);

  /** Focuses the text straight away, so nothing typed right after pressing Enter goes missing. */
  const backToText = () => {
    editor.view.focus();
    onDone();
  };

  const apply = (event: FormEvent) => {
    event.preventDefault();
    const href = toLink(address);
    if (!href) {
      setInvalid(true);
      return;
    }
    const chain = editor.chain();
    if (editor.state.selection.empty && !existing) {
      // Nothing was selected to turn into a link, so the address itself becomes the text.
      chain.insertContent({ type: "text", text: address.trim(), marks: [{ type: "link", attrs: { href } }] }).run();
    } else {
      chain.extendMarkRange("link").setLink({ href }).run();
    }
    backToText();
  };

  const remove = () => {
    editor.chain().extendMarkRange("link").unsetLink().run();
    backToText();
  };

  return (
    <form
      className="flex flex-wrap items-center gap-2 border-b border-line bg-sky-pale px-(--edge) py-2.5"
      onSubmit={apply}
      onKeyDown={(event) => event.key === "Escape" && backToText()}
    >
      <label className="font-semibold" htmlFor="link-address">
        Link to
      </label>
      <input
        id="link-address"
        className="field h-9 max-w-xs flex-1"
        placeholder="example.com/page"
        value={address}
        aria-invalid={invalid}
        aria-describedby={invalid ? "link-error" : undefined}
        autoFocus
        onChange={(event) => {
          setAddress(event.target.value);
          setInvalid(false);
        }}
      />
      <button type="submit" className="button button-navy">
        {existing ? "Update" : "Add link"}
      </button>
      {existing && (
        <>
          <a className="text-button px-1" href={existing} target="_blank" rel="noopener noreferrer">
            Open it
          </a>
          <button type="button" className="text-button px-1" onClick={remove}>
            Remove link
          </button>
        </>
      )}
      {invalid && (
        <p id="link-error" className="basis-full font-medium text-danger">
          That isn’t a web or email address. Try something like example.com.
        </p>
      )}
    </form>
  );
}
