"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Star } from "lucide-react";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { apiFetch } from "@/lib/api";
import { resolveImage } from "@/lib/resolveImage";
import { errorMessage } from "@/store/toast";

const COMMENT_LIMIT = 1000;

type Review = { rating: number; comment: string | null; hidden: boolean; updatedAt: string };
type Purchase = {
  productId: string;
  name: string;
  slug: string;
  image: string;
  review: Review | null;
};

export default function MyReviewsPage() {
  const user = useRequireAuth();
  const [purchases, setPurchases] = useState<Purchase[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<Purchase[]>("/reviews/mine")
      .then(setPurchases)
      .catch((failure: unknown) =>
        setError(errorMessage(failure, "Não foi possível carregar suas compras.")),
      );
  }, [user]);

  return (
    <section className="mx-auto min-h-[70vh] w-full max-w-3xl px-4 py-10 md:py-16">
      <Link href="/account" className="inline-flex min-h-11 items-center text-sm text-white/65 hover:text-[var(--gold)]">
        ← Minha conta
      </Link>
      <h1 className="mt-2 text-3xl bs-title">Minhas avaliações</h1>
      <p className="mt-3 text-sm text-white/70">
        Aparecem aqui os produtos de pedidos pagos e entregues. Seu primeiro nome é exibido junto da
        avaliação.
      </p>

      {error && (
        <p role="alert" className="mt-6 text-sm text-red-400">
          {error}
        </p>
      )}
      {!purchases && !error && <p className="mt-6 text-sm text-white/65">Carregando...</p>}
      {purchases?.length === 0 && (
        <p className="mt-6 rounded-2xl border border-white/10 p-5 text-sm text-white/70">
          Ainda não há produtos para avaliar. A avaliação é liberada depois da entrega.
        </p>
      )}

      <ul className="mt-6 space-y-4">
        {purchases?.map((purchase) => (
          <li key={purchase.productId}>
            <ReviewForm purchase={purchase} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReviewForm({ purchase }: { purchase: Purchase }) {
  const [saved, setSaved] = useState(purchase.review);
  const [rating, setRating] = useState(purchase.review?.rating ?? 0);
  const [comment, setComment] = useState(purchase.review?.comment ?? "");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const id = `review-${purchase.productId}`;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!rating) {
      setMessage({ ok: false, text: "Escolha de 1 a 5 estrelas." });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const review = await apiFetch<Review>(`/reviews/product/${purchase.productId}`, {
        method: "PUT",
        body: JSON.stringify({ rating, comment }),
      });
      setSaved(review);
      setMessage({ ok: true, text: "Avaliação salva." });
    } catch (failure) {
      setMessage({ ok: false, text: errorMessage(failure, "Não foi possível salvar.") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} aria-label={`Avaliação de ${purchase.name}`} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex gap-4">
        <span className="relative block aspect-[3/4] w-16 shrink-0 overflow-hidden rounded-xl bg-white/5">
          <Image src={resolveImage(purchase.image)} alt="" fill sizes="64px" className="object-cover" />
        </span>
        <Link href={`/product/${purchase.slug}`} className="min-w-0 self-center text-sm hover:text-[var(--gold)]">
          {purchase.name}
        </Link>
      </div>

          <fieldset className="mt-2">
            <legend className="sr-only">Nota de {purchase.name}</legend>
            <div className="flex">
              {[1, 2, 3, 4, 5].map((step) => (
                <label key={step} className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--gold)]">
                  <input
                    type="radio"
                    name={id}
                    value={step}
                    checked={rating === step}
                    onChange={() => setRating(step)}
                    className="sr-only"
                  />
                  <span className="sr-only">
                    {step} {step === 1 ? "estrela" : "estrelas"}
                  </span>
                  <Star size={24} aria-hidden="true" className={step <= rating ? "fill-[var(--gold)] text-[var(--gold)]" : "text-white/35"} />
                </label>
              ))}
            </div>
          </fieldset>

      <label htmlFor={`${id}-comment`} className="mb-2 mt-4 block text-xs uppercase tracking-widest text-white/65">
        Comentário (opcional)
      </label>
      <textarea
        id={`${id}-comment`}
        value={comment}
        maxLength={COMMENT_LIMIT}
        rows={3}
        onChange={(event) => setComment(event.target.value)}
        className="w-full rounded-xl border border-white/15 bg-black/60 px-4 py-3 text-base outline-none focus:border-[var(--gold)]"
      />
      <p className="text-right text-xs text-white/60">
        {comment.length}/{COMMENT_LIMIT}
      </p>

      {saved?.hidden && (
        <p className="mt-2 text-sm text-amber-300">
          Esta avaliação foi ocultada pela moderação e não aparece na loja.
        </p>
      )}
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`mt-2 text-sm ${message.ok ? "text-emerald-400" : "text-red-400"}`}>
          {message.text}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="mt-3 min-h-11 rounded-full bg-[var(--gold)] px-6 text-xs font-semibold uppercase tracking-[0.2em] text-black disabled:opacity-60"
      >
        {busy ? "Salvando..." : saved ? "Atualizar avaliação" : "Enviar avaliação"}
      </button>
    </form>
  );
}
