"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";

type Props = {
  page: number;
  totalPages: number;
  setPage: (page: number) => void;
};

export default function Pagination({ page, totalPages, setPage }: Props) {
  if (totalPages <= 1) return null;
  return (
    <nav aria-label="Páginas" className="flex items-center justify-center gap-2 text-sm">
      <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="btn">
        <ChevronLeft size={16} aria-hidden />
        Anterior
      </button>
      <span className="px-2 tabular-nums text-[var(--muted)]">
        {page} de {totalPages}
      </span>
      <button
        type="button"
        disabled={page >= totalPages}
        onClick={() => setPage(page + 1)}
        className="btn"
      >
        Próxima
        <ChevronRight size={16} aria-hidden />
      </button>
    </nav>
  );
}
