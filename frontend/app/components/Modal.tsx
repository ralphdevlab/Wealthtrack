"use client";

import { useEffect, useId, useRef } from "react";
import { CloseIcon } from "./Icons";

type ModalProps = {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Tailwind max-width class for the panel */
  width?: string;
  /** Hide the corner close button (confirm dialogs use explicit Cancel buttons) */
  hideCloseButton?: boolean;
  /** Prevent closing while a request is in flight */
  busy?: boolean;
};

/**
 * Accessible dialog: role="dialog", labelled by its title, closes on Escape
 * and backdrop click, moves focus into the panel on open and returns it to
 * the element that opened it on close.
 */
export default function Modal({
  title,
  onClose,
  children,
  width = "max-w-md",
  hideCloseButton = false,
  busy = false,
}: ModalProps) {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  // Latest props in refs so the mount effect below runs once
  // (re-running it would steal focus back to the first field on every render)
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);
  useEffect(() => {
    onCloseRef.current = onClose;
    busyRef.current = busy;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const panel = panelRef.current;
    const firstField = panel?.querySelector<HTMLElement>(
      "input, select, textarea, button:not([data-close])"
    );
    (firstField ?? panel)?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busyRef.current) onCloseRef.current();
      // Keep Tab inside the dialog
      if (e.key === "Tab" && panel) {
        const focusables = panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      opener?.focus?.();
    };
  }, []);

  return (
    <div
      className="dialog-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`dialog-panel w-full ${width} max-h-[90dvh] overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl outline-none`}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-lg font-semibold text-gray-900">
            {title}
          </h2>
          {!hideCloseButton && (
            <button
              type="button"
              data-close
              onClick={onClose}
              aria-label="Close dialog"
              className="press -m-2 grid h-10 w-10 place-items-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 focus-visible:outline-2 focus-visible:outline-brand-500"
            >
              <CloseIcon size={20} />
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
