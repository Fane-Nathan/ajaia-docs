import { X } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "./Logo";

interface SidebarProps {
  /** Whether it stands beside the page. Only matters where there is room for that. */
  shown: boolean;
  /** Whether it covers the page. Only matters on small screens, where it slides in from the side. */
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}

export function Sidebar({ shown, open, onClose, children }: SidebarProps) {
  return (
    <>
      {open && <div className="no-print fixed inset-0 z-30 bg-navy/60 md:hidden" onClick={onClose} />}
      <aside
        className={`sidebar no-print ${shown ? "" : "md:hidden"}`}
        data-open={open}
        aria-label="Documents"
        onKeyDown={(event) => event.key === "Escape" && onClose()}
      >
        <div className="flex h-17 shrink-0 items-center gap-2.5 px-5 md:pl-14">
          <Logo className="size-7" />
          <span className="text-lg font-bold text-white">Ajaia Docs</span>
          <button type="button" className="icon-button -mr-2 ml-auto md:hidden" onClick={onClose} aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        {children}
      </aside>
    </>
  );
}
