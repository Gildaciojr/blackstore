"use client";

import { useId } from "react";
import { createPortal } from "react-dom";
import { useModal } from "./modal";

type Props = {
  open: boolean;
  title: string;
  description?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  /** Vermelho para o que apaga ou descarta; dourado para seguir em frente. */
  tone?: "danger" | "primary";
  onConfirm: () => void;
  onCancel: () => void;
};

export default function ConfirmModal({
  open,
  title,
  description,
  confirmText = "Confirmar",
  cancelText = "Cancelar",
  tone = "danger",
  onConfirm,
  onCancel,
}: Props) {
  const ref = useModal<HTMLDivElement>(open, onCancel);
  const id = useId();

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-4 sm:items-center"
      onMouseDown={(event) => event.target === event.currentTarget && onCancel()}
    >
      <div
        ref={ref}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={id}
        aria-describedby={description ? `${id}-d` : undefined}
        tabIndex={-1}
        className="bs-in w-full max-w-md rounded-2xl border border-[var(--line-2)] bg-[var(--surface)] p-5 outline-none sm:p-6"
      >
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        {description && (
          <div id={`${id}-d`} className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            {description}
          </div>
        )}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onCancel} data-autofocus className="btn">
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`btn ${tone === "danger" ? "!border-red-600 !bg-red-600 hover:!bg-red-500" : "btn-primary"}`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
