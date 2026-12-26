"use client";

import Link from "next/link";
import { Pencil, SlidersHorizontal, Trash2 } from "lucide-react";
import Thumb from "@/components/ui/Thumb";
import { money, type CommerceRules } from "@/lib/commerce";
import {
  freeUnits,
  LOW_STOCK,
  priceRange,
  reservedUnits,
  suspiciousSizes,
  wholesaleCents,
} from "../catalog";
import { BULK_PRICES_ENABLED } from "../features";
import { LIST_PATH } from "../session";
import type { Product } from "../types/types";

type Props = {
  products: Product[];
  rules: CommerceRules | undefined;
  view: "tabela" | "cartoes" | "lista";
  selected: string[];
  highlight: string | null;
  onSelect: (id: string) => void;
  onSelectAll: (ids: string[], checked: boolean) => void;
  onOpen: (product: Product) => void;
  onQuick: (product: Product) => void;
  onDelete: (product: Product) => void;
};

const range = ({ min, max }: { min: number; max: number }) =>
  min === max ? money(min / 100) : `${money(min / 100)} a ${money(max / 100)}`;

function Stock({ product }: { product: Product }) {
  const free = freeUnits(product);
  const reserved = reservedUnits(product);
  const tone =
    free === 0
      ? "border-red-400/30 bg-red-400/10 text-red-300"
      : free <= LOW_STOCK
        ? "border-amber-400/30 bg-amber-400/10 text-amber-300"
        : "text-white";
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1">
      <span data-stock className={`badge tabular-nums ${tone}`}>
        {free === 0 ? "Sem estoque" : `${free} ${free === 1 ? "livre" : "livres"}`}
      </span>
      {reserved > 0 && (
        <span className="text-xs tabular-nums text-[var(--muted2)]">{reserved} reserv.</span>
      )}
    </span>
  );
}

function Flags({ product }: { product: Product }) {
  const odd = suspiciousSizes(product);
  if (product.active !== false && product.wholesaleEnabled !== false && odd.length === 0) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {product.active === false && <span className="badge text-[var(--muted)]">Fora da loja</span>}
      {product.wholesaleEnabled === false && (
        <span className="badge text-[var(--muted)]">Só varejo</span>
      )}
      {odd.length > 0 && (
        <span
          title={`Preço muito abaixo do preço-base: ${odd.join(", ")}`}
          className="badge border-amber-400/40 bg-amber-400/10 text-amber-300"
        >
          Conferir preço {odd.join(", ")}
        </span>
      )}
    </span>
  );
}

function Wholesale({ product, rules }: { product: Product; rules: CommerceRules | undefined }) {
  const { min, max } = priceRange(product);
  const low = wholesaleCents(rules, min, product.wholesaleEnabled !== false);
  const high = wholesaleCents(rules, max, product.wholesaleEnabled !== false);
  if (high === null) return <span className="text-[var(--muted2)]">—</span>;
  return <>{range({ min: low ?? high, max: high })}</>;
}

export default function ProductTable(props: Props) {
  if (props.view === "tabela") return <Table {...props} />;
  return <Cards {...props} />;
}

function Table({
  products,
  rules,
  selected,
  highlight,
  onSelect,
  onSelectAll,
  onOpen,
  onQuick,
  onDelete,
}: Props) {
  const all = products.every((product) => selected.includes(product.id));
  return (
    <div className="card overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            {BULK_PRICES_ENABLED && (
              <th className="w-12 !pr-0">
                <input
                  type="checkbox"
                  aria-label="Marcar os produtos desta página"
                  className="block h-5 w-5 accent-[var(--gold)]"
                  checked={all}
                  onChange={(event) =>
                    onSelectAll(
                      products.map((product) => product.id),
                      event.target.checked,
                    )
                  }
                />
              </th>
            )}
            <th>Produto</th>
            <th>Varejo</th>
            <th>Atacado</th>
            <th>Estoque</th>
            <th>
              <span className="sr-only">Ações</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {products.map((product, index) => (
            <tr
              key={product.id}
              data-product={product.id}
              className={highlight === product.id ? "bg-[var(--gold-soft)]" : ""}
            >
              {BULK_PRICES_ENABLED && (
                <td className="!pr-0">
                  <input
                    type="checkbox"
                    aria-label={`Marcar ${product.name}`}
                    className="block h-5 w-5 accent-[var(--gold)]"
                    checked={selected.includes(product.id)}
                    onChange={() => onSelect(product.id)}
                  />
                </td>
              )}
              <td className="w-[44%]">
                <Link
                  href={`${LIST_PATH}/${product.id}`}
                  onClick={() => onOpen(product)}
                  prefetch={false}
                  className="group flex items-center gap-3.5"
                >
                  <Thumb src={product.image} size={96} eager={index < 8} className="h-14 w-12" />
                  <span className="min-w-0">
                    <span className="block break-words font-medium group-hover:text-[var(--gold-2)]">
                      {product.name}
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-[var(--muted2)]">
                      {product.category?.name}
                      <Flags product={product} />
                    </span>
                  </span>
                </Link>
              </td>
              <td className="font-medium tabular-nums">
                {range(priceRange(product))}
              </td>
              <td className="tabular-nums text-[var(--muted)]">
                <Wholesale product={product} rules={rules} />
              </td>
              <td>
                <Stock product={product} />
              </td>
              <td className="!pl-0">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => onQuick(product)}
                    aria-label={`Edição rápida de ${product.name}`}
                    title="Edição rápida: preço e estoque"
                    className="icon-btn"
                  >
                    <SlidersHorizontal size={17} aria-hidden />
                  </button>
                  <Link
                    href={`${LIST_PATH}/${product.id}`}
                    onClick={() => onOpen(product)}
                    prefetch={false}
                    aria-label={`Editar ${product.name}`}
                    title="Editar"
                    className="icon-btn"
                  >
                    <Pencil size={17} aria-hidden />
                  </Link>
                  <button
                    type="button"
                    onClick={() => onDelete(product)}
                    aria-label={`Excluir ${product.name}`}
                    title="Excluir"
                    className="icon-btn hover:!text-red-300"
                  >
                    <Trash2 size={17} aria-hidden />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cards({ products, rules, view, selected, highlight, onSelect, onOpen, onQuick }: Props) {
  const large = view === "cartoes";
  return (
    <ul
      className={
        large
          ? "grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(210px,1fr))]"
          : "grid gap-2.5 md:grid-cols-2"
      }
    >
      {products.map((product, index) => (
        <li
          key={product.id}
          data-product={product.id}
          className={`card relative flex overflow-hidden ${large ? "flex-col" : "items-stretch"} ${
            highlight === product.id || selected.includes(product.id)
              ? "!border-[var(--gold)]/60"
              : ""
          }`}
        >
          <Link
            href={`${LIST_PATH}/${product.id}`}
            onClick={() => onOpen(product)}
            prefetch={false}
            className={`flex min-w-0 flex-1 ${large ? "flex-col" : "items-center gap-3 p-2.5"}`}
          >
            <Thumb
              src={product.image}
              size={large ? 320 : 96}
              eager={index < 8}
              className={large ? "aspect-[4/5] w-full !rounded-none" : "h-24 w-20"}
            />
            <span className={`min-w-0 flex-1 ${large ? "p-3 pb-1" : ""}`}>
              <span className="line-clamp-2 break-words text-[15px] font-medium leading-snug">
                {product.name}
              </span>
              <span className="mt-1 block text-sm font-medium tabular-nums">
                {range(priceRange(product))}
              </span>
              <span className="block text-[13px] tabular-nums text-[var(--muted2)]">
                Atacado <Wholesale product={product} rules={rules} />
              </span>
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Stock product={product} />
                <Flags product={product} />
              </span>
            </span>
          </Link>
          <div
            className={`flex justify-between ${
              large ? "items-center px-1.5 pb-1.5" : "flex-col border-l border-[var(--line)]"
            }`}
          >
            {BULK_PRICES_ENABLED && (
              <label
                className={`flex h-11 w-11 cursor-pointer items-center justify-center ${
                  large ? "" : "flex-1"
                }`}
              >
                <input
                  type="checkbox"
                  aria-label={`Marcar ${product.name}`}
                  className="h-5 w-5 accent-[var(--gold)]"
                  checked={selected.includes(product.id)}
                  onChange={() => onSelect(product.id)}
                />
              </label>
            )}
            <button
              type="button"
              onClick={() => onQuick(product)}
              aria-label={`Edição rápida de ${product.name}`}
              title="Edição rápida: preço e estoque"
              className={`icon-btn ${large ? "" : "!h-auto min-h-11 flex-1 !rounded-none border-t border-[var(--line)]"}`}
            >
              <SlidersHorizontal size={18} aria-hidden />
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
