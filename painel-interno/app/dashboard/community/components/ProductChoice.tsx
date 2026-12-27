"use client";

import { useMemo, useState } from "react";
import { Shirt, X } from "lucide-react";
import { applyFilters, DEFAULT_FILTERS } from "@/app/dashboard/products/catalog";
import { PRODUCTS } from "@/app/dashboard/products/components/useProductSave";
import type { Product } from "@/app/dashboard/products/types/types";
import Dialog from "@/components/ui/Dialog";
import SearchInput from "@/components/ui/SearchInput";
import { LoadError } from "@/components/ui/states";
import Thumb from "@/components/ui/Thumb";
import { useResource } from "@/lib/resource";

export type ChosenProduct = Pick<Product, "id" | "name" | "image">;

type Props = {
  value: ChosenProduct | null;
  disabled: boolean;
  onChange: (product: ChosenProduct | null) => void;
};

/** Um produto do catálogo, ou nenhum. O catálogo só é lido quando a lista abre. */
export default function ProductChoice({ value, disabled, onChange }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="input flex min-w-0 items-center gap-3 text-left !text-sm"
        >
          {value ? (
            <Thumb src={value.image} size={96} className="h-10 w-8" />
          ) : (
            <Shirt size={18} aria-hidden className="shrink-0 text-white/50" />
          )}
          <span className={`min-w-0 flex-1 break-words ${value ? "" : "text-[var(--muted2)]"}`}>
            {value?.name ?? "Escolher no catálogo"}
          </span>
        </button>
        {value && (
          <button
            type="button"
            disabled={disabled}
            aria-label="Tirar o produto"
            onClick={() => onChange(null)}
            className="icon-btn shrink-0"
          >
            <X size={18} aria-hidden />
          </button>
        )}
      </div>
      {open && (
        <Choices
          onClose={() => setOpen(false)}
          onPick={(product) => {
            onChange(product);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function Choices({ onClose, onPick }: { onClose: () => void; onPick: (product: ChosenProduct) => void }) {
  const products = useResource<Product[]>(PRODUCTS);
  const [q, setQ] = useState("");
  const visible = useMemo(
    () => applyFilters(products.data ?? [], { ...DEFAULT_FILTERS, q, ordem: "nome" }),
    [products.data, q],
  );

  return (
    <Dialog open variant="side" width="sm:max-w-lg" title="Produto da foto" onClose={onClose}>
      <div className="space-y-3">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar por nome" />
        {products.error && (
          <LoadError
            message={products.error}
            stale={products.data !== undefined}
            onRetry={() => void products.refresh()}
          />
        )}
        {!products.data && !products.error && (
          <div role="status" aria-label="Carregando" className="skeleton h-40" />
        )}
        <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)] empty:hidden">
          {visible.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                onClick={() => onPick({ id: product.id, name: product.name, image: product.image })}
                className="flex min-h-14 w-full items-center gap-3 py-2 text-left hover:text-[var(--gold-2)]"
              >
                <Thumb src={product.image} size={96} className="h-12 w-10" />
                <span className="min-w-0 flex-1 break-words text-sm">{product.name}</span>
                {product.active === false && (
                  <span className="shrink-0 text-xs text-[var(--muted2)]">Fora da loja</span>
                )}
              </button>
            </li>
          ))}
        </ul>
        {products.data && visible.length === 0 && (
          <p className="text-sm text-[var(--muted2)]">Nenhum produto com esta busca.</p>
        )}
      </div>
    </Dialog>
  );
}
