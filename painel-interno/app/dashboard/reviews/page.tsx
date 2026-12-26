"use client";

import { useState, type FormEvent } from "react";
import { MessageSquareText } from "lucide-react";
import { notify } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import { apiFetch } from "@/lib/api";
import { useResource } from "@/lib/resource";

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

const fieldClass = "input mt-1.5";

const FILTERS = [
  ["all", "Todas"],
  ["VISIBLE", "Publicadas"],
  ["HIDDEN", "Ocultas"],
] as const;

export default function ReviewsPage() {
  const { data: reviews, error, refresh } = useResource<Review[]>("/admin/reviews");
  const [filter, setFilter] = useState<"all" | "VISIBLE" | "HIDDEN">("all");

  const visible = (reviews ?? []).filter((review) => filter === "all" || review.status === filter);

  return (
    <section className="space-y-5">
      <PageHeader title="Avaliações" />

      <div role="group" aria-label="Situação" className="flex flex-wrap gap-1.5">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            className="chip"
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <LoadError message={error} stale={reviews !== undefined} onRetry={() => void refresh()} />
      )}
      {!reviews && !error && <RowsSkeleton rows={3} height={130} />}
      {reviews && visible.length === 0 && (
        <EmptyState icon={MessageSquareText} title="Nenhuma avaliação" />
      )}

      <ul className="grid items-start gap-3 xl:grid-cols-2">
        {visible.map((review) => (
          <li key={`${review.id}-${review.status}`} className="card p-4 sm:p-5">
            <ReviewCard review={review} onChanged={refresh} />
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
      notify(hidden ? "Avaliação restaurada." : "Avaliação ocultada.");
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
      <p className="mt-1 text-sm text-[var(--muted2)]">
        {review.customer.name} {review.customer.surname} · Pedido #{review.orderId.slice(0, 8)} ·{" "}
        {new Date(review.updatedAt).toLocaleDateString("pt-BR")}
      </p>
      <p className="mt-2 text-[var(--gold)]">
        Nota {review.rating} de 5 · {hidden ? "Oculta" : "Publicada"}
      </p>
      {review.comment && <p className="mt-2 whitespace-pre-wrap break-words text-sm">{review.comment}</p>}
      {review.moderationNote && (
        <p className="mt-2 text-sm text-[var(--muted2)]">
          Última moderação
          {review.moderationReason ? ` (${REASONS[review.moderationReason] ?? review.moderationReason})` : ""}:{" "}
          {review.moderationNote}
        </p>
      )}

      <details className="mt-3">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm underline underline-offset-4">{hidden ? "Restaurar" : "Moderar"}</summary>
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
          <button type="submit" disabled={busy} className="btn justify-self-start">
            {hidden ? "Restaurar avaliação" : "Ocultar avaliação"}
          </button>
        </form>
      </details>
    </article>
  );
}
