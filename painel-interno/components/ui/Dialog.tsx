"use client";

import { useId } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useModal } from "./modal";

type Props = {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  /** Barra fixa no rodapé da janela: nunca cobre o conteúdo. */
  footer?: React.ReactNode;
  /** `side` abre como painel lateral no computador; no celular, as duas ocupam a tela. */
  variant?: "center" | "side";
  width?: string;
};

export default function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  variant = "center",
  width = "sm:max-w-2xl",
}: Props) {
  const ref = useModal<HTMLDivElement>(open, onClose);
  const id = useId();

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className={`fixed inset-0 z-50 flex bg-black/70 ${
        variant === "side" ? "justify-end" : "items-end justify-center sm:items-center sm:p-6"
      }`}
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={`bs-in flex w-full flex-col overflow-hidden border-[var(--line)] bg-[var(--bg-2)] outline-none ${width} ${
          variant === "side"
            ? "h-dvh sm:border-l"
            : "h-dvh sm:h-auto sm:max-h-[min(90dvh,900px)] sm:rounded-2xl sm:border"
        }`}
      >
        <header className="flex items-start gap-3 border-b border-[var(--line)] px-4 py-3 sm:px-6 sm:py-4">
          <div className="min-w-0 flex-1 py-1.5">
            <h2 id={id} className="break-words text-lg font-semibold leading-snug">
              {title}
            </h2>
            {description && <div className="mt-1 text-sm text-[var(--muted2)]">{description}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="icon-btn -mr-2">
            <X size={20} aria-hidden />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
          {children}
        </div>
        {footer && (
          <footer className="safe-bottom flex flex-wrap items-center justify-end gap-2 border-t border-[var(--line)] px-4 pt-3 sm:px-6">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}
