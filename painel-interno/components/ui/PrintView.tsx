"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";

/** Folha em fundo claro, para conferir na tela ou imprimir sem o restante do painel. */
export default function PrintView({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      data-print
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[70] overflow-auto bg-white p-4 text-black sm:p-8"
    >
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex flex-wrap justify-end gap-3 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-full bg-black px-5 py-3 text-sm text-white"
          >
            Imprimir
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-black/30 px-5 py-3 text-sm"
          >
            Fechar
          </button>
        </div>
        <h1 className="mb-4 text-2xl font-semibold">{title}</h1>
        {children}
      </div>
    </div>,
    document.body,
  );
}
