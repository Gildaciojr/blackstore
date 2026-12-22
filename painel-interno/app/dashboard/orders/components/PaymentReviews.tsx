"use client";

import { useCallback, useEffect, useState } from "react";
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
}: {
  onChanged: () => void;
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
    void load();
  }, [load]);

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

  return (
    <section
      aria-label="Revisão de pagamentos"
      className="bs-glass border border-white/10 rounded-[30px] p-4 sm:p-6"
    >
      <h3 className="text-xl sm:text-2xl font-light">
        Revisão de pagamentos ({reviews.length})
      </h3>

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}
      {!error && reviews.length === 0 && (
        <p className="mt-3 text-sm text-white/50">Nada para conferir.</p>
      )}

      <div className="mt-4 space-y-4 max-h-[32rem] overflow-y-auto">
        {reviews.map((review) => (
          <article
            key={review.id}
            data-order={review.id}
            className="border border-yellow-400/20 rounded-2xl p-4 space-y-2 text-sm"
          >
            <p className="break-words">
              <span className="font-mono">#{review.id.slice(0, 8)}</span> ·{" "}
              {review.customer.name} {review.customer.surname} ·{" "}
              <strong>{money(review.total)}</strong>
            </p>
            <p className="text-white/50">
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
                <ul className="text-white/60 space-y-1">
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
                  className="px-4 py-2 border border-white/20 rounded-full text-xs hover:border-white disabled:opacity-50"
                >
                  {busy === review.id ? "Consultando..." : "Reconciliar com PagBank"}
                </button>
                {review.canRelease && releasing !== review.id && (
                  <button
                    onClick={() => openRelease(review.id)}
                    disabled={busy !== null}
                    className="ml-2 px-4 py-2 border border-red-400/40 text-red-300 rounded-full text-xs hover:border-red-400 disabled:opacity-50"
                  >
                    Liberar reserva
                  </button>
                )}
                {review.canRelease && releasing === review.id && (
                  <div className="border border-red-400/30 rounded-2xl p-3 space-y-2">
                    <p>
                      O pedido será cancelado e o estoque e o cupom voltam à
                      venda. Não há como desfazer.
                    </p>
                    <label className="flex gap-2 items-start">
                      <input
                        type="checkbox"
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
                      className="w-full bg-black border border-white/20 rounded-md p-2"
                    />
                    <div className="flex gap-2">
                      <button
                        onClick={() => void release(review.id)}
                        disabled={
                          busy !== null ||
                          !confirmed ||
                          responsible.trim().length < 3
                        }
                        className="px-4 py-2 bg-red-500 text-black rounded-full text-xs disabled:opacity-40"
                      >
                        Confirmar liberação
                      </button>
                      <button
                        onClick={() => openRelease(null)}
                        className="px-4 py-2 border border-white/20 rounded-full text-xs"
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
        <details className="mt-4 text-sm text-white/60">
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
    </section>
  );
}
