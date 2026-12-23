"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";

type Review = {
  id: string;
  rating: number;
  comment: string | null;
  status: "VISIBLE" | "HIDDEN";
  moderationReason: string | null;
  moderationNote: string | null;
  moderatedAt: string | null;
  createdAt: string;
  updatedAt: string;
  orderId: string;
  product: { id: string; name: string; slug: string };
  customer: { name: string; surname: string };
};

/** Motivos de conteúdo. Nota baixa não é motivo para ocultar. */
const REASONS: Record<string, string> = {
  offensive: "Ofensa ou linguagem abusiva",
  "personal-data": "Expõe dados pessoais",
  spam: "Propaganda ou spam",
  "off-topic": "Não trata do produto",
  illegal: "Conteúdo ilegal",
};

const fieldClass =
  "mt-1 w-full rounded-lg border border-white/20 bg-black px-3 py-2 text-base outline-none focus:border-[var(--gold)]";

export default function ReviewsPage() {
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [filter, setFilter] = useState<"all" | "VISIBLE" | "HIDDEN">("all");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setReviews(await apiFetch<Review[]>("/admin/reviews"));
    } catch {
      setError("Não foi possível carregar as avaliações.");
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const visible = (reviews ?? []).filter((review) => filter === "all" || review.status === filter);

  return (
    <section>
      <h1 className="mb-6 text-3xl">Avaliações</h1>

      <label className="mb-6 block max-w-xs text-sm text-white/70">
        Situação
        <select value={filter} onChange={(event) => setFilter(event.target.value as typeof filter)} className={fieldClass}>
          <option value="all">Todas</option>
          <option value="VISIBLE">Publicadas</option>
          <option value="HIDDEN">Ocultas</option>
        </select>
      </label>

      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      {!reviews && !error && <p className="text-white/60">Carregando...</p>}
      {reviews && visible.length === 0 && <p className="text-white/60">Nenhuma avaliação.</p>}

      <ul className="space-y-4">
        {visible.map((review) => (
          <li key={`${review.id}-${review.status}`} className="rounded-xl border border-white/10 p-5">
            <ReviewCard review={review} onChanged={load} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReviewCard({ review, onChanged }: { review: Review; onChanged: () => Promise<void> }) {
  const hidden = review.status === "HIDDEN";
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!hidden && !reason) {
      setError("Escolha o motivo.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/admin/reviews/${review.id}`, {
        method: "PATCH",
        body: JSON.stringify(
          hidden ? { action: "restore", note } : { action: "hide", reason, note },
        ),
      });
      await onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível moderar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <article>
      <p className="font-semibold">{review.product.name}</p>
      <p className="mt-1 text-sm text-white/60">
        {review.customer.name} {review.customer.surname} · Pedido #{review.orderId.slice(0, 8)} ·{" "}
        {new Date(review.updatedAt).toLocaleDateString("pt-BR")}
      </p>
      <p className="mt-2 text-[var(--gold)]">
        Nota {review.rating} de 5 · {hidden ? "Oculta" : "Publicada"}
      </p>
      {review.comment && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{review.comment}</p>}
      {review.moderationNote && (
        <p className="mt-2 text-sm text-white/60">
          Última moderação
          {review.moderationReason ? ` (${REASONS[review.moderationReason] ?? review.moderationReason})` : ""}:{" "}
          {review.moderationNote}
        </p>
      )}

      <details className="mt-3">
        <summary className="cursor-pointer text-sm underline">{hidden ? "Restaurar" : "Moderar"}</summary>
        <form onSubmit={handleSubmit} className="mt-3 grid max-w-xl gap-3">
          {!hidden && (
            <label className="text-sm">
              Motivo
              <select value={reason} onChange={(event) => setReason(event.target.value)} className={fieldClass}>
                <option value="">Escolha</option>
                {Object.entries(REASONS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="text-sm">
            Justificativa (mínimo de 10 caracteres)
            <textarea value={note} maxLength={500} rows={2} onChange={(event) => setNote(event.target.value)} className={fieldClass} />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          <button type="submit" disabled={busy} className="min-h-11 justify-self-start rounded-full border border-white/20 px-5 text-sm disabled:opacity-50">
            {hidden ? "Restaurar avaliação" : "Ocultar avaliação"}
          </button>
        </form>
      </details>
    </article>
  );
}
