export interface Toast {
  id: number;
  kind: "info" | "error";
  message: string;
}

export type Notify = (message: string, kind?: Toast["kind"]) => void;

export function Toasts({ toasts }: { toasts: Toast[] }) {
  return (
    <div
      role="status"
      className="no-print pointer-events-none fixed inset-x-4 bottom-5 z-50 flex flex-col items-center gap-2"
    >
      {toasts.map((toast) => (
        <p key={toast.id} className={toast.kind === "error" ? "toast toast-error" : "toast"}>
          {toast.message}
        </p>
      ))}
    </div>
  );
}
