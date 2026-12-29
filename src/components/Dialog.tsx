import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

interface DialogProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * The browser's own dialog, open for as long as it's rendered. It keeps focus inside and closes on Escape.
 *
 * Put `data-focus-first` on whatever should have focus when it opens. React's `autoFocus` can't do it, because that
 * runs before the dialog is showing.
 */
export function Dialog({ title, onClose, children }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    const openedFrom = document.activeElement;
    if (!dialog?.open) dialog?.showModal();
    dialog?.querySelector<HTMLElement>("[data-focus-first]")?.focus();
    return () => {
      dialog?.close();
      if (openedFrom instanceof HTMLElement) openedFrom.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Pressing (not releasing) outside closes it, so dragging a text selection past the edge doesn't.
      onMouseDown={(event) => event.target === ref.current && onClose()}
    >
      <div className="p-6 sm:p-7">
        <div className="mb-5 flex items-start justify-between gap-6">
          <h2 id={titleId} className="min-w-0 text-xl leading-tight font-bold text-balance wrap-anywhere">
            {title}
          </h2>
          <button type="button" className="icon-button -mt-1.5 -mr-2" onClick={onClose} aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

interface ConfirmDialogProps {
  title: string;
  body: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}

export function ConfirmDialog({ title, body, action, onConfirm, onClose }: ConfirmDialogProps) {
  return (
    <Dialog title={title} onClose={onClose}>
      <p>{body}</p>
      <div className="mt-7 flex justify-end gap-2">
        <button type="button" className="button button-plain" onClick={onClose} data-focus-first>
          Cancel
        </button>
        <button type="button" className="button button-danger" onClick={onConfirm}>
          {action}
        </button>
      </div>
    </Dialog>
  );
}
