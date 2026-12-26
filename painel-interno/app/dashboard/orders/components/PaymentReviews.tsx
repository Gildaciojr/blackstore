"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, CircleAlert } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { orderStatusLabel } from "../status";

type Attempt = {
  number: number;
  method: string;
  status: string;
  amount: number;
  providerRef: string | null;
  expiresAt: string | null;
  reviewReason: string | null;
  reviewAt: string | null;
  createdAt: string;
};

type Review = {
  id: string;
  total: number;
  status: string;
  reservationStatus: string | null;
  createdAt: string;
  customer: { name: string; surname: string };
  payment: { method: string; status: string; attempts: Attempt[] } | null;
  reasons: string[];
  reviewSince: string;
  canRelease: boolean;
};

type Release = {
  id: string;
  orderId: string;
  responsible: string;
  createdAt: string;
};

const REASONS: Record<string, string> = {
  unknown_result:
    "O PagBank não respondeu: não se sabe se houve cobrança. Confira no painel do PagBank.",
  pix_expiry_not_confirmed:
    "PIX vencido, mas o PagBank ainda não confirmou o cancelamento.",
  pix_expiry_unknown: "PIX sem validade confirmada pelo PagBank.",
  payment_in_analysis: "Pagamento em análise há mais tempo que o previsto.",
  paid_on_previous_attempt:
    "PagBank informou pagamento de uma tentativa anterior. Confira possível cobrança em dobro.",
  paid_after_release:
    "Pagamento confirmado depois de o estoque ser liberado. Combine a entrega ou o reembolso.",
  paid_after_failure:
    "Pagamento confirmado depois de uma recusa. Confira no PagBank antes de enviar.",
  paid_amount_mismatch: "Valor pago diferente do valor do pedido.",
  paid_with_conflicting_identifiers:
    "Pagamento informado com identificadores que não conferem.",
  ambiguous_identifier: "Identificador do PagBank repetido em mais de um pagamento.",
  unattributed_event:
    "PagBank informou pagamento que não dá para ligar a uma tentativa. Confira no PagBank.",
  stuck_processing: "Cobrança iniciada e não concluída.",
  reservation_without_deadline: "Pagamento antigo em aberto, sem prazo de liberação.",
  order_without_payment: "Pedido antigo sem pagamento, com estoque reservado.",
};

const PAYMENT_STATUS: Record<string, string> = {
  processing: "Processando",
  pending: "Aguardando",
  paid: "Pago",
  failed: "Recusado ou encerrado",
};

const OUTCOMES: Record<string, string> = {
  processed: "PagBank consultado: situação atualizada.",
  duplicate: "PagBank consultado: nada mudou.",
  ignored: "PagBank consultado: resposta não aplicada. Confira o motivo na lista.",
  manual_review: "Não dá para resolver automaticamente. Confira no painel do PagBank.",
  throttled: "Consulta feita há pouco. Aguarde 30 segundos.",
  unavailable: "PagBank indisponível agora. Tente mais tarde.",
};

const money = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const when = (value: string) => new Date(value).toLocaleString("pt-BR");
const label = (status: string) => PAYMENT_STATUS[status] ?? status;

export default function PaymentReviews({
  onChanged,
  onReady,
}: {
  onChanged: () => void;
  /** Primeira leitura concluída, com ou sem falha. */
  onReady: () => void;
}) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});

  const [releases, setReleases] = useState<Release[]>([]);
  const [releasing, setReleasing] = useState<string | null>(null);
  const [responsible, setResponsible] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([
        apiFetch<Review[]>("/admin/payment-reviews"),
        apiFetch<Release[]>("/admin/payment-reviews/releases"),
      ]).then(
        ([data, released]) => {
          setReleases(released);
          setReviews(data);
          setError(null);
        },
        () => setError("Não foi possível carregar a revisão de pagamentos."),
      ),
    [],
  );

  useEffect(() => {
    void load().then(onReady);
  }, [load, onReady]);

  async function reconcile(orderId: string) {
    if (busy) return;
    setBusy(orderId);
    let message: string;
    try {
      const result = await apiFetch<{ outcome: string }>(
        `/payment/${orderId}/reconcile/admin`,
        { method: "POST" },
      );
      message = OUTCOMES[result.outcome] ?? "Consulta concluída.";
    } catch (failure) {
      message =
        failure instanceof Error ? failure.message : "Falha na consulta.";
    }
    setMessages((current) => ({ ...current, [orderId]: message }));
    await load();
    onChanged();
    setBusy(null);
  }

  function openRelease(orderId: string | null) {
    setReleasing(orderId);
    setConfirmed(false);
  }

  async function release(orderId: string) {
    if (busy) return;
    setBusy(orderId);
    let message = "Reserva liberada.";
    try {
      await apiFetch(`/admin/payment-reviews/${orderId}/release`, {
        method: "POST",
        body: JSON.stringify({ confirmedUnpaid: true, responsible }),
      });
      openRelease(null);
    } catch (failure) {
      message =
        failure instanceof Error ? failure.message : "Falha ao liberar.";
    }
    setMessages((current) => ({ ...current, [orderId]: message }));
    await load();
    onChanged();
    setBusy(null);
  }

  // Sem nada a conferir, a tela fica só com os pedidos. Falha de leitura sempre aparece.
  if (error) {
    return (
      <p role="alert" className="rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-sm text-red-200">
        {error}
      </p>
    );
  }
  if (reviews.length === 0 && releases.length === 0) return null;

  return (
    <details
      aria-label="Revisão de pagamentos"
      data-reviews
      className={`card group ${reviews.length > 0 ? "!border-yellow-400/35" : ""}`}
    >
      <summary className="flex min-h-13 list-none items-center gap-3 px-4 py-3 text-sm sm:px-5 [&::-webkit-details-marker]:hidden">
        <CircleAlert
          size={18}
          aria-hidden
          className={reviews.length > 0 ? "shrink-0 text-yellow-300" : "shrink-0 text-[var(--muted2)]"}
        />
        <span className="flex-1 font-medium">
          {reviews.length === 1
            ? "1 pagamento para conferir"
            : `${reviews.length} pagamentos para conferir`}
        </span>
        <ChevronDown
          size={18}
          aria-hidden
          className="shrink-0 text-[var(--muted2)] transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="border-t border-[var(--line)] p-4 sm:p-5">

      {reviews.length === 0 && (
        <p className="text-sm text-[var(--muted2)]">Nada para conferir.</p>
      )}

      <div className="grid gap-3 xl:grid-cols-2">
        {reviews.map((review) => (
          <article
            key={review.id}
            data-order={review.id}
            className="space-y-2 rounded-xl border border-[var(--line)] p-4 text-sm"
          >
            <p className="break-words">
              <span className="font-mono">#{review.id.slice(0, 8)}</span> ·{" "}
              {review.customer.name} {review.customer.surname} ·{" "}
              <strong>{money(review.total)}</strong>
            </p>
            <p className="text-[var(--muted2)]">
              Pedido {orderStatusLabel(review.status).toLowerCase()} de{" "}
              {when(review.createdAt)} · em revisão desde{" "}
              {when(review.reviewSince)} ·{" "}
              {review.reservationStatus === "RESERVED"
                ? "estoque reservado"
                : "estoque sem reserva"}
            </p>
            {review.reasons.map((reason) => (
              <p key={reason} className="text-yellow-300">
                {REASONS[reason] ?? reason}
              </p>
            ))}
            {review.payment ? (
              <>
                <p>
                  Pagamento atual: {review.payment.method} ·{" "}
                  {label(review.payment.status)}
                </p>
                <ul className="text-[var(--muted2)] space-y-1">
                  {review.payment.attempts.map((attempt) => (
                    <li key={attempt.number} className="break-all">
                      Tentativa {attempt.number}: {attempt.method},{" "}
                      {label(attempt.status)}, {money(attempt.amount)},{" "}
                      {when(attempt.createdAt)}
                      {attempt.providerRef ? ` · ${attempt.providerRef}` : ""}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={() => void reconcile(review.id)}
                  disabled={busy !== null}
                  className="btn mr-2"
                >
                  {busy === review.id ? "Consultando..." : "Reconciliar com PagBank"}
                </button>
                {review.canRelease && releasing !== review.id && (
                  <button
                    onClick={() => openRelease(review.id)}
                    disabled={busy !== null}
                    className="btn btn-danger"
                  >
                    Liberar reserva
                  </button>
                )}
                {review.canRelease && releasing === review.id && (
                  <div className="mt-2 space-y-3 rounded-xl border border-red-400/30 p-3">
                    <p>
                      O pedido será cancelado e o estoque e o cupom voltam à
                      venda. Não há como desfazer.
                    </p>
                    <label className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="h-5 w-5 shrink-0 accent-[var(--gold)]"
                        checked={confirmed}
                        onChange={(e) => setConfirmed(e.target.checked)}
                      />
                      <span>
                        Conferi no painel do PagBank que este PIX não foi pago.
                      </span>
                    </label>
                    <input
                      aria-label="Seu nome"
                      placeholder="Seu nome"
                      maxLength={80}
                      value={responsible}
                      onChange={(e) => setResponsible(e.target.value)}
                      className="input"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => void release(review.id)}
                        disabled={
                          busy !== null ||
                          !confirmed ||
                          responsible.trim().length < 3
                        }
                        className="btn !border-red-600 !bg-red-600"
                      >
                        Confirmar liberação
                      </button>
                      <button
                        onClick={() => openRelease(null)}
                        className="btn"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </>
            ) : null}
            {messages[review.id] && (
              <p role="status" className="text-white/70">
                {messages[review.id]}
              </p>
            )}
          </article>
        ))}
      </div>

      {releases.length > 0 && (
        <details className="mt-4 text-sm text-[var(--muted2)]">
          <summary>Liberações manuais recentes ({releases.length})</summary>
          <ul className="mt-2 space-y-1">
            {releases.map((item) => (
              <li key={item.id}>
                #{item.orderId.slice(0, 8)} · {item.responsible} ·{" "}
                {when(item.createdAt)}
              </li>
            ))}
          </ul>
        </details>
      )}
      </div>
    </details>
  );
}
