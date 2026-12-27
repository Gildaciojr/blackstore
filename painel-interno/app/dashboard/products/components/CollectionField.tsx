"use client";

import { Check } from "lucide-react";
import type { Collection } from "../collections";

/** Coleções de um produto: um toque inclui, outro retira. */
export default function CollectionField({
  collections,
  selected,
  error,
  onChange,
  onRetry,
}: {
  collections: Collection[] | undefined;
  selected: string[];
  error: string | null;
  onChange: (ids: string[]) => void;
  onRetry: () => void;
}) {
  if (!collections) {
    return error ? (
      <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-[var(--muted)]">
        <p className="min-w-0 flex-1">
          As coleções não carregaram. O restante do produto pode ser salvo normalmente.
        </p>
        <button type="button" onClick={onRetry} className="btn">
          Tentar de novo
        </button>
      </div>
    ) : (
      <div role="status" aria-label="Carregando coleções" className="skeleton h-11" />
    );
  }
  return (
    <>
      <div role="group" aria-label="Coleções" className="flex flex-wrap gap-2">
        {collections.map(({ id, name }) => {
          const on = selected.includes(id);
          return (
            <button
              key={id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? selected.filter((item) => item !== id) : [...selected, id])}
              className="chip !min-h-11"
            >
              {on && <Check size={15} aria-hidden />}
              {name}
            </button>
          );
        })}
      </div>
      <p className="hint">Define em quais filtros da loja a peça aparece. Pode ser mais de um.</p>
    </>
  );
}
