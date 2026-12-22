import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import "./WorkspaceDrawer.css";

/** Native modal keeps focus inside, supports Escape and restores the trigger. */
export function WorkspaceDrawer({
  title,
  onClose,
  children,
  footer,
  centered = false,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  centered?: boolean;
}) {
  const titleId = useId();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      dialog?.close();
      trigger?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className={`workspace-drawer${centered ? " workspace-dialog" : ""}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }}
    >
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" aria-label="关闭详情" onClick={onClose}>
          <X size={20} aria-hidden="true" />
        </button>
      </header>
      <div className="workspace-drawer-body">{children}</div>
      <footer>
        {footer ?? (
          <button type="button" onClick={onClose}>
            返回工作台
          </button>
        )}
      </footer>
    </dialog>
  );
}
