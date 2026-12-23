"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import Stars from "@/components/ui/Stars";
import { useNearViewport } from "@/hooks/useNearViewport";
import { apiFetch } from "@/lib/api";

type Summary = {
  count: number;
  average: number | null;
  items: {
    id: string;
    rating: number;
    comment: string | null;
    author: string;
    createdAt: string;
  }[];
};

const PAGE = 4;

export default function ProductReviews({ productId }: { productId: string }) {
  const [anchor, near] = useNearViewport<HTMLDivElement>("200px");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    if (!near) return;
    let active = true;
    apiFetch<Summary>(`/reviews/product/${productId}`)
      .then((data) => {
        if (!active) return;
        if (Array.isArray(data?.items)) setSummary(data);
        else setFailed(true);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [near, productId]);

  return (
    <div ref={anchor} className="relative z-10 mx-auto max-w-7xl px-4 sm:px-6 md:px-8">
      <section aria-labelledby="reviews-title" className="border-t border-white/10 py-8">
        <h2 id="reviews-title" className="text-lg font-light uppercase tracking-[0.2em]">
          Avaliações
        </h2>

        {!summary && (
          <p className="mt-3 min-h-24 text-sm text-white/65">
            {failed ? "Não foi possível carregar as avaliações agora." : "Carregando avaliações..."}
          </p>
        )}

        {summary?.count === 0 && (
          <div className="mt-3">
            <Stars value={0} />
            <p className="mt-2 text-sm text-white/70">
              Este produto ainda não tem avaliações. Quem comprar e receber poderá ser o primeiro a
              avaliar.
            </p>
          </div>
        )}

        {summary && summary.count > 0 && summary.average !== null && (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <span className="text-3xl text-[var(--gold)]">
                {summary.average.toLocaleString("pt-BR", { minimumFractionDigits: 1 })}
              </span>
              <Stars value={summary.average} size={20} />
              <span className="text-sm text-white/70">
                {summary.count} {summary.count === 1 ? "avaliação" : "avaliações"}
              </span>
            </div>
            <ul className="mt-5 grid gap-3 md:grid-cols-2">
              {summary.items.slice(0, shown).map((review) => (
                <li key={review.id} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                  <Stars value={review.rating} />
                  {review.comment && (
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed text-white/85">
                      {review.comment}
                    </p>
                  )}
                  <p className="mt-3 flex flex-wrap items-center gap-x-2 text-xs text-white/65">
                    <span>{review.author}</span>
                    <span className="text-emerald-300">Compra verificada</span>
                    <span>{new Date(review.createdAt).toLocaleDateString("pt-BR")}</span>
                  </p>
                </li>
              ))}
            </ul>
            {summary.items.length > shown && (
              <button
                type="button"
                onClick={() => setShown((value) => value + PAGE * 2)}
                className="mt-4 min-h-11 rounded-full border border-white/20 px-6 text-xs uppercase tracking-widest"
              >
                Ver mais avaliações
              </button>
            )}
          </>
        )}

        <Link href="/account/reviews" prefetch={false} className="mt-4 inline-flex min-h-11 items-center text-sm text-[var(--gold)] underline underline-offset-4">
          Comprou este produto? Avalie
        </Link>
      </section>
    </div>
  );
}
