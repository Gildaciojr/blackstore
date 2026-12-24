"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState } from "react";
import { availableUnits, brl, MAX_LINE_QUANTITY, retailPriceOf, wholesalePriceOf } from "@/lib/commerce";
import type { Product, Variant } from "@/lib/parseProduct";
import { useCart } from "@/store/cart";
import { errorMessage, notify } from "@/store/toast";

type CardProduct = Pick<
  Product,
  | "id"
  | "slug"
  | "name"
  | "price"
  | "oldPrice"
  | "stock"
  | "available"
  | "maxQuantity"
  | "variants"
  | "wholesalePrice"
>;

type Row = {
  key: string;
  variant: Variant | null;
  label: string;
  retail: number;
  wholesale: number;
  unavailable: boolean;
};

function rowsOf(product: CardProduct): Row[] {
  const variants = product.variants ?? [];
  const list: (Variant | null)[] = variants.length > 0 ? variants : [null];
  return list.flatMap((variant) => {
    const wholesale = wholesalePriceOf(product, variant);
    if (wholesale === null) return [];
    return [
      {
        key: variant?.id ?? "unico",
        variant,
        label: variant?.size ?? "Único",
        retail: retailPriceOf(product, variant),
        wholesale,
        unavailable: (variant ? variant.stock : product.stock) <= 0,
      },
    ];
  });
}

/** Grade de tamanhos de um modelo: escolhe várias peças e adiciona de uma vez. */
export default function WholesaleCard({
  product,
  image,
  priority = false,
}: {
  product: CardProduct;
  image: string;
  priority?: boolean;
}) {
  const addBatch = useCart((state) => state.addBatch);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [adding, setAdding] = useState(false);
  // Trava síncrona: dois toques no mesmo instante não enviam a grade duas vezes.
  const sending = useRef(false);
  // A mesma grade reenviada após uma falha é a mesma compra, não uma nova.
  const intent = useRef<{ signature: string; id: string } | null>(null);

  const rows = rowsOf(product);
  const amount = (row: Row) => quantities[row.key] ?? 0;
  const pieces = rows.reduce((sum, row) => sum + amount(row), 0);
  const total = rows.reduce((sum, row) => sum + amount(row) * row.wholesale, 0);
  const savings = rows.reduce((sum, row) => sum + amount(row) * (row.retail - row.wholesale), 0);

  function change(row: Row, delta: number) {
    setQuantities((current) => ({
      ...current,
      [row.key]: Math.min(MAX_LINE_QUANTITY, Math.max(0, (current[row.key] ?? 0) + delta)),
    }));
  }

  async function add() {
    if (sending.current || pieces === 0) return;
    sending.current = true;
    setAdding(true);
    const base = {
      name: product.name,
      oldPrice: product.oldPrice ?? undefined,
      image,
    };
    try {
      const chosen = rows.filter((row) => amount(row) > 0);
      const signature = JSON.stringify(chosen.map((row) => [row.key, amount(row)]));
      if (intent.current?.signature !== signature) {
        intent.current = { signature, id: crypto.randomUUID() };
      }
      await addBatch(
        product.id,
        "WHOLESALE",
        intent.current.id,
        chosen.map((row) => ({
          ...base,
          variantId: row.variant?.id,
          size: row.variant?.size,
          price: row.wholesale,
          retailPrice: row.retail,
          available: availableUnits(row.variant ?? product),
          quantity: amount(row),
        })),
      );
      intent.current = null;
      setQuantities({});
      notify.success(
        `${pieces} ${pieces === 1 ? "peça" : "peças"} de ${product.name} na sacola.`,
        { label: "Ver sacola", href: "/cart" },
      );
    } catch (error) {
      notify.error(errorMessage(error, "Não foi possível adicionar à sacola."));
    } finally {
      sending.current = false;
      setAdding(false);
    }
  }

  return (
    <article
      data-wholesale-card
      aria-label={product.name}
      className="flex h-full min-w-0 flex-col rounded-2xl border border-white/10 bg-white/[0.02] p-3"
    >
      <div className="flex gap-3">
        <Link
          href={`/product/${product.slug}`}
          aria-label={`Ver ${product.name}`}
          className="relative aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-xl bg-white/5"
        >
          <Image
            src={image}
            alt=""
            fill
            sizes="96px"
            loading={priority ? "eager" : "lazy"}
            className="object-cover"
          />
        </Link>
        <h3 className="min-w-0 break-words font-sans text-sm leading-snug text-white/90">
          {product.name}
        </h3>
      </div>

      <ul className="mt-3 divide-y divide-white/10">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-2 py-1.5">
            <span className="w-9 shrink-0 text-sm font-semibold">{row.label}</span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-sm text-[var(--gold)]">{brl(row.wholesale)}</span>
              <span className="block text-[11px] text-white/55">
                <span className="sr-only">Varejo: </span>
                <span className="line-through">{brl(row.retail)}</span>
              </span>
            </span>
            {row.unavailable ? (
              <span className="text-xs text-white/55">Indisponível</span>
            ) : (
              <span className="flex shrink-0 items-center rounded-full border border-white/20">
                <button
                  type="button"
                  aria-label={`Diminuir tamanho ${row.label} de ${product.name}`}
                  disabled={amount(row) === 0 || adding}
                  onClick={() => change(row, -1)}
                  className="h-11 w-11 text-lg disabled:opacity-30"
                >
                  −
                </button>
                <output
                  aria-label={`Quantidade no tamanho ${row.label}`}
                  className="min-w-6 text-center text-sm"
                >
                  {amount(row)}
                </output>
                <button
                  type="button"
                  aria-label={`Aumentar tamanho ${row.label} de ${product.name}`}
                  disabled={adding}
                  onClick={() => change(row, 1)}
                  className="h-11 w-11 text-lg disabled:opacity-30"
                >
                  +
                </button>
              </span>
            )}
            <span className="w-[5.25rem] shrink-0 text-right text-xs text-white/70 max-[359px]:hidden">
              {amount(row) > 0 ? brl(amount(row) * row.wholesale) : ""}
            </span>
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-3">
        <p className="min-h-10 text-xs text-white/70" aria-live="polite">
          {pieces > 0 &&
            `${pieces} ${pieces === 1 ? "peça" : "peças"} · ${brl(total)} · economia de ${brl(savings)}`}
        </p>
        <button
          type="button"
          onClick={add}
          disabled={pieces === 0 || adding}
          className="bs-btn bs-btn-primary w-full"
        >
          {adding ? "Adicionando..." : "Adicionar à sacola"}
        </button>
      </div>
    </article>
  );
}
