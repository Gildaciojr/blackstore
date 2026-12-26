"use client";

import { useMemo, useState } from "react";
import Dialog from "@/components/ui/Dialog";
import SearchInput from "@/components/ui/SearchInput";
import Thumb from "@/components/ui/Thumb";
import { money } from "@/lib/commerce";
import { applyFilters, DEFAULT_FILTERS, priceRange } from "../catalog";
import type { Category, Product } from "../types/types";

/** Escolha de produtos com busca e categoria. */
export default function ProductPicker({
  products,
  categories,
  initial,
  onClose,
  onDone,
}: {
  products: Product[];
  categories: Category[];
  initial: string[];
  onClose: () => void;
  onDone: (ids: string[]) => void;
}) {
  const [ids, setIds] = useState(() => new Set(initial));
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState("");
  const visible = useMemo(
    () => applyFilters(products, { ...DEFAULT_FILTERS, q, categoria, ordem: "nome" }),
    [products, q, categoria],
  );
  const all = visible.length > 0 && visible.every((product) => ids.has(product.id));

  function toggle(list: string[], on: boolean) {
    setIds((current) => {
      const next = new Set(current);
      for (const id of list) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  return (
    <Dialog
      open
      variant="side"
      width="sm:max-w-lg"
      title="Escolher produtos"
      onClose={onClose}
      footer={
        <>
          <p className="mr-auto text-sm text-[var(--muted)]">{ids.size} marcados</p>
          <button type="button" className="btn btn-primary" onClick={() => onDone([...ids])}>
            Usar estes produtos
          </button>
        </>
      }
    >
      <div className="space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar por nome" />
        <select
          aria-label="Categoria"
          className="input"
          value={categoria}
          onChange={(event) => setCategoria(event.target.value)}
        >
          <option value="">Todas as categorias</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-[var(--muted)]">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[var(--gold)]"
            checked={all}
            onChange={(event) =>
              toggle(
                visible.map((product) => product.id),
                event.target.checked,
              )
            }
          />
          Marcar os {visible.length} da lista
        </label>
        <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {visible.map((product) => {
            const { min, max } = priceRange(product);
            return (
              <li key={product.id}>
                <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                  <input
                    type="checkbox"
                    className="h-5 w-5 shrink-0 accent-[var(--gold)]"
                    checked={ids.has(product.id)}
                    onChange={(event) => toggle([product.id], event.target.checked)}
                  />
                  <Thumb src={product.image} size={96} className="h-12 w-10" />
                  <span className="min-w-0 flex-1 break-words text-sm">{product.name}</span>
                  <span className="shrink-0 text-right text-sm tabular-nums text-[var(--muted)]">
                    {money(min / 100)}
                    {max !== min && <span className="block text-xs">a {money(max / 100)}</span>}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
        {visible.length === 0 && (
          <p className="text-sm text-[var(--muted2)]">Nenhum produto com esta busca.</p>
        )}
      </div>
    </Dialog>
  );
}
