"use client";

import { useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  encryptCard,
  formatCardNumber,
  normalizeCvv,
  normalizeExpiry,
  normalizeInstallments,
  validateCard,
} from "@/lib/pagseguro";

type Props = {
  orderId: string;
  /** Tentativa recusada que está na tela; a API só cobra de novo se ainda for a atual. */
  afterAttempt: number;
  onFinished: (message: string | null) => Promise<void>;
};

const inputClass =
  "w-full bg-black border border-white/20 p-3 rounded-md text-sm text-white";

/** Nova cobrança no mesmo pedido: itens, valores, endereço e frete não mudam. */
export default function RetryPayment({
  orderId,
  afterAttempt,
  onFinished,
}: Props) {
  const [method, setMethod] = useState<"pix" | "card">("pix");
  const [number, setNumber] = useState("");
  const [name, setName] = useState("");
  const [expiry, setExpiry] = useState("");
  const [cvv, setCvv] = useState("");
  const [installments, setInstallments] = useState(1);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const lock = useRef(false);

  async function handlePay() {
    if (lock.current) return;
    const card = { number, name, expiry, cvv };
    if (method === "card") {
      const invalid = validateCard(card);
      if (invalid) {
        setProblem(invalid);
        return;
      }
    }

    lock.current = true;
    setSending(true);
    setProblem(null);
    let requested = false;

    try {
      const cardToken = method === "card" ? await encryptCard(card) : undefined;
      requested = true;
      await apiFetch("/payment", {
        method: "POST",
        body: JSON.stringify({
          orderId,
          method,
          afterAttempt,
          ...(cardToken
            ? { cardToken, installments, holderName: name.trim() }
            : {}),
        }),
      });
      await onFinished(null);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Não foi possível pagar agora.";
      setProblem(message);
      if (requested) await onFinished(message);
    } finally {
      lock.current = false;
      setSending(false);
    }
  }

  return (
    <div data-testid="retry-payment">
      <p className="text-[11px] uppercase tracking-widest text-white/65 mb-4">
        Escolha como pagar este pedido
      </p>

      <div className="flex gap-3 mb-5">
        {(["pix", "card"] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={method === option}
            onClick={() => setMethod(option)}
            className={`flex-1 py-3 rounded-full border text-xs uppercase tracking-[0.18em] ${
              method === option
                ? "border-[var(--gold)] text-[var(--gold)]"
                : "border-white/20 text-white/70"
            }`}
          >
            {option === "pix" ? "PIX" : "Cartão"}
          </button>
        ))}
      </div>

      {method === "card" && (
        <div className="space-y-3 mb-5">
          <input
            aria-label="Número do cartão"
            placeholder="Número do cartão"
            inputMode="numeric"
            value={number}
            onChange={(e) => setNumber(formatCardNumber(e.target.value))}
            className={inputClass}
          />
          <input
            aria-label="Nome impresso no cartão"
            placeholder="Nome impresso no cartão"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputClass}
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              aria-label="Validade"
              placeholder="MM/AA"
              inputMode="numeric"
              value={expiry}
              onChange={(e) => setExpiry(normalizeExpiry(e.target.value))}
              className={inputClass}
            />
            <input
              aria-label="CVV"
              placeholder="CVV"
              inputMode="numeric"
              value={cvv}
              onChange={(e) => setCvv(normalizeCvv(e.target.value))}
              className={inputClass}
            />
          </div>
          <select
            aria-label="Parcelas"
            value={installments}
            onChange={(e) => setInstallments(normalizeInstallments(e.target.value))}
            className={inputClass}
          >
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={3}>3x</option>
          </select>
        </div>
      )}

      {problem && (
        <p role="alert" className="text-sm text-red-400 mb-4">
          {problem}
        </p>
      )}

      <button
        type="button"
        onClick={() => void handlePay()}
        disabled={sending}
        className="w-full py-4 rounded-full bg-[var(--gold)] text-black text-xs tracking-[0.18em] uppercase font-medium disabled:opacity-50"
      >
        {sending ? "Processando..." : "Pagar agora"}
      </button>
    </div>
  );
}
