"use client";

import Link from "next/link";
import { brl } from "@/lib/commerce";
import { useCommerce } from "@/store/commerce";

/** Entrada para o atacado, logo depois da abertura da página inicial. */
export default function WholesaleBanner() {
  const rules = useCommerce((state) => state.rules);
  if (!rules?.enabled) return null;

  return (
    <section aria-labelledby="atacado-titulo" className="px-4 pt-6 sm:px-6 md:px-8 md:pt-10">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-4 rounded-2xl border border-[var(--gold)]/45 bg-gradient-to-br from-[var(--gold)]/15 via-black to-black p-5 md:flex-row md:items-center md:justify-between md:p-8">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold)]">
            Atacado Blackstore
          </p>
          <h2 id="atacado-titulo" className="bs-heading mt-1">
            A partir de {rules.wholesaleMinPieces} peças
          </h2>
          <p className="mt-2 text-sm text-white/75">
            {brl(rules.wholesaleDiscountCents / 100)} de desconto em cada peça. Misture modelos e
            tamanhos.
          </p>
        </div>
        <Link href="/atacado" className="bs-btn bs-btn-primary shrink-0">
          Comprar no atacado
        </Link>
      </div>
    </section>
  );
}
