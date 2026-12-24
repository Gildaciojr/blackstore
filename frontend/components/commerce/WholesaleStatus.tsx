"use client";

import Link from "next/link";
import { useState } from "react";
import { brl } from "@/lib/commerce";
import { isPendingItem, retailCentsOfWholesale, useCart } from "@/store/cart";
import { useCommerce } from "@/store/commerce";
import { errorMessage, notify } from "@/store/toast";

/** Situação das peças de atacado da sacola. */
export function useWholesaleState() {
  const items = useCart((state) => state.items);
  // As somas partem de `items`: assim a primeira pintura no navegador é igual à do servidor.
  const wholesale = items.filter((item) => item.channel === "WHOLESALE");
  const pieces = wholesale.reduce((sum, item) => sum + item.quantity, 0);
  const savings = Number(
    wholesale
      .reduce(
        (sum, item) => sum + ((item.retailPrice ?? item.price) - item.price) * item.quantity,
        0,
      )
      .toFixed(2),
  );
  const rules = useCommerce((state) => state.rules);
  const unavailable = items.some((item) => item.wholesaleUnavailable);
  const minimum = rules?.enabled ? rules.wholesaleMinPieces : null;
  const missing = pieces > 0 && minimum !== null ? Math.max(0, minimum - pieces) : 0;
  // Atacado desligado depois de as peças entrarem na sacola.
  const closed = pieces > 0 && rules !== null && !rules.enabled;
  return {
    pieces,
    savings,
    minimum,
    missing,
    blocked: missing > 0 || unavailable || closed,
    unavailable: unavailable || closed,
  };
}

export function missingMessage(pieces: number, missing: number) {
  const selected = `${pieces} ${pieces === 1 ? "peça" : "peças"}`;
  return `Você selecionou ${selected}. Adicione mais ${missing} para comprar no atacado.`;
}

/**
 * Progresso do mínimo e a opção de levar as peças pelo preço de varejo.
 * Os preços só mudam quando o cliente confirma.
 */
export default function WholesaleStatus({ onNavigate }: { onNavigate?: () => void }) {
  const { pieces, savings, minimum, missing, blocked, unavailable } = useWholesaleState();
  const items = useCart((state) => state.items);
  const total = useCart((state) => state.total());
  const convert = useCart((state) => state.convertToRetail);
  const percent = useCart((state) => state.couponPercent);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  if (pieces === 0) return null;

  // Total como ficaria no varejo, com o cupom valendo sobre todas as peças.
  const retail = items.reduce(
    (sum, item) => sum + (item.retailPrice ?? item.price) * item.quantity,
    0,
  );
  const current = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const retailOnly = items
    .filter((item) => item.channel !== "WHOLESALE")
    .reduce((sum, item) => sum + item.price * item.quantity, 0);
  const couponNow = Number((retailOnly * (percent / 100)).toFixed(2));
  const couponThen = Number((retail * (percent / 100)).toFixed(2));
  const retailTotal = total - current + couponNow + retail - couponThen;

  async function confirm() {
    setBusy(true);
    try {
      // O valor confirmado acompanha o pedido de conversão.
      // Na conta, o valor é o das linhas já gravadas; a sacola do visitante é toda local.
      const saved = items.filter((item) => !isPendingItem(item));
      await convert(retailCentsOfWholesale(saved.length ? saved : items));
      setConfirming(false);
    } catch (error) {
      notify.error(errorMessage(error, "Não foi possível alterar a sacola."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-wholesale-status
      className={`rounded-xl border p-3 text-sm ${
        blocked ? "border-[var(--gold)]/60 bg-[var(--gold)]/10" : "border-white/15 bg-white/[0.03]"
      }`}
    >
      <p role="status" className="text-white">
        {unavailable
          ? "Há peças que não estão mais disponíveis no atacado."
          : missing > 0
            ? missingMessage(pieces, missing)
            : `Atacado: ${pieces} peças. Você economiza ${brl(savings)}.`}
      </p>
      {percent > 0 && (
        <p className="mt-1 text-xs text-white/65">Cupons valem somente para peças de varejo.</p>
      )}
      {minimum !== null && missing > 0 && !unavailable && (
        <progress
          aria-label="Peças para o atacado"
          max={minimum}
          value={pieces}
          className="bs-progress mt-2"
        />
      )}
      {blocked && (
        <div className="mt-2 flex flex-col gap-2">
          {!unavailable && (
            <Link href="/atacado" onClick={onNavigate} className="bs-btn bs-btn-secondary">
              Adicionar peças
            </Link>
          )}
          {confirming ? (
            <div className="rounded-lg border border-white/15 p-3">
              <p className="text-white/85">
                As peças de atacado passam ao preço de varejo. Novo total:{" "}
                <strong className="text-[var(--gold)]">{brl(retailTotal)}</strong>
              </p>
              <ul data-conversion-lines className="mt-2 max-h-48 space-y-1 overflow-y-auto text-xs text-white/70">
                {items
                  .filter((item) => item.channel === "WHOLESALE")
                  .map((item) => (
                    <li key={item.cartItemId}>
                      {item.quantity} × {item.name}
                      {item.size ? ` (${item.size})` : ""}: de {brl(item.price)} para{" "}
                      {brl(item.retailPrice ?? item.price)} cada
                    </li>
                  ))}
              </ul>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={confirm} className="bs-btn bs-btn-primary">
                  {busy ? "Alterando..." : "Confirmar"}
                </button>
                <button type="button" onClick={() => setConfirming(false)} className="bs-btn bs-btn-secondary">
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="min-h-11 text-sm text-white/75 underline underline-offset-4 hover:text-[var(--gold)]"
            >
              Comprar essas peças no varejo
            </button>
          )}
        </div>
      )}
    </div>
  );
}
