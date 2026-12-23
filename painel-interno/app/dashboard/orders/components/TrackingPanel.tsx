"use client";

import { useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { orderStatusLabel } from "../status";
import { Order } from "../types/types";

type Props = {
  order: Order;
  onSaved: () => Promise<void>;
};

const inputClass =
  "mt-1 w-full rounded-lg border border-white/20 bg-black px-3 py-2 text-base outline-none focus:border-[var(--gold)]";

/** Dados informados pela loja; nenhuma transportadora é consultada. */
export default function TrackingPanel({ order, onSaved }: Props) {
  const [carrier, setCarrier] = useState(order.carrier ?? "");
  const [trackingCode, setTrackingCode] = useState(order.trackingCode ?? "");
  const [trackingUrl, setTrackingUrl] = useState(order.trackingUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const paid = order.payment?.status === "paid";
  const events = order.events ?? [];

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/admin/orders/${order.id}/tracking`, {
        method: "PATCH",
        body: JSON.stringify({ carrier, trackingCode, trackingUrl }),
      });
      await onSaved();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar o rastreio.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mb-8 rounded-xl border border-white/10 p-4 sm:mb-10 sm:p-6">
      <h3 className="mb-4 text-base sm:text-lg">Transporte e histórico</h3>

      {paid ? (
        <form onSubmit={handleSubmit} noValidate className="grid gap-4 md:grid-cols-2">
          <label className="text-sm">
            Transportadora
            <input value={carrier} maxLength={60} onChange={(event) => setCarrier(event.target.value)} className={inputClass} />
          </label>
          <label className="text-sm">
            Código de rastreamento
            <input value={trackingCode} maxLength={60} onChange={(event) => setTrackingCode(event.target.value)} className={inputClass} />
          </label>
          <label className="text-sm md:col-span-2">
            Link de rastreamento (https)
            <input type="url" value={trackingUrl} maxLength={500} placeholder="https://" onChange={(event) => setTrackingUrl(event.target.value)} className={inputClass} />
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-400 md:col-span-2">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={saving}
            className="min-h-11 rounded-full border border-white/20 px-4 text-sm hover:border-white disabled:opacity-50 md:justify-self-start"
          >
            {saving ? "Salvando..." : "Salvar rastreio"}
          </button>
        </form>
      ) : (
        <p className="text-sm text-white/60">
          Pagamento não confirmado: não há dados de envio a registrar.
        </p>
      )}

      <h4 className="mb-2 mt-6 text-sm text-white/60">Histórico de atualizações</h4>
      {events.length === 0 ? (
        <p className="text-sm text-white/60">Nenhuma atualização registrada.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {events.map((item) => (
            <li key={item.id} className="flex flex-wrap justify-between gap-2 border-b border-white/10 pb-2">
              <span className="break-all">
                {item.status === "tracking"
                  ? `Rastreio: ${[item.carrier, item.trackingCode].filter(Boolean).join(" · ") || "removido"}`
                  : orderStatusLabel(item.status)}
              </span>
              <span className="text-white/60">{new Date(item.createdAt).toLocaleString("pt-BR")}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
