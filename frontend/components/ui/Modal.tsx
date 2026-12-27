"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";

type Props = {
  title: string;
  onClose: () => void;
  /** Posição e tamanho do painel. */
  variant: "right" | "left" | "top" | "full" | "card";
  children: React.ReactNode;
};

const VARIANTS: Record<Props["variant"], string> = {
  right: "bs-panel bs-panel-right",
  left: "bs-panel bs-panel-left",
  top: "bs-panel bs-panel-top",
  full: "bs-panel bs-panel-full",
  card: "bs-panel bs-panel-card",
};

/**
 * Painel sobre o <dialog> do navegador: foco preso, Esc fecha, o resto da página
 * fica inerte e o foco volta a quem abriu.
 */
export default function Modal({ title, onClose, variant, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement;
    if (!dialog.open) dialog.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = overflow;
      dialog.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={VARIANTS[variant]}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Toque fora do conteúdo (no fundo escurecido) fecha o painel.
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex h-full max-h-[inherit] flex-col">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-4 py-2">
          <p className="text-xs uppercase tracking-[0.18em] text-white/70">{title}</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="flex h-11 w-11 items-center justify-center rounded-full text-white/80 hover:text-[var(--gold)]"
          >
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
