import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import { Plugin } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Extension } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { isLinkAddress } from "./links";

/**
 * What a document can contain. The editor and the history preview share this list, so a version always looks the
 * same in both, and anything that isn't on it (scripts, images, unknown tags) is dropped rather than shown.
 */
export const documentExtensions = [
  StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
  Underline,
  // "inclusive" would make everything typed after a link part of that link.
  Link.extend({ inclusive: false }).configure({
    openOnClick: false,
    defaultProtocol: "https",
    isAllowedUri: isLinkAddress,
    shouldAutoLink: isLinkAddress,
    HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
  }),
];

/**
 * Tab nests a list item and indents anything else. The browser would jump to the next button instead, and whatever
 * was typed after that would be lost. Shift+Tab still leaves the text, so nobody using only a keyboard gets stuck.
 */
export const TabStaysInText = Extension.create({
  name: "tabStaysInText",
  addKeyboardShortcuts() {
    return {
      Tab: ({ editor }) => {
        if (editor.isActive("listItem")) {
          editor.commands.sinkListItem("listItem");
        } else {
          // An em space, because ordinary spaces at the start of a line disappear when a document is opened again.
          const indent = editor.isActive("codeBlock") ? "  " : "\u2003";
          editor.view.dispatch(editor.state.tr.insertText(indent, editor.state.selection.from).scrollIntoView());
        }
        return true;
      },
    };
  },
});

/** Keeps the selected words marked while focus is elsewhere, so it's clear what a link is about to be put on. */
export const KeepSelectionVisible = Extension.create({
  name: "keepSelectionVisible",
  addProseMirrorPlugins() {
    const { editor } = this;
    return [
      new Plugin({
        props: {
          decorations({ doc, selection }) {
            if (editor.isFocused || selection.empty) return null;
            return DecorationSet.create(doc, [Decoration.inline(selection.from, selection.to, { class: "selected" })]);
          },
        },
      }),
    ];
  },
});
