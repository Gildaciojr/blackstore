"use client";

import { useState } from "react";
import PrintView from "@/components/ui/PrintView";
import { apiFetch } from "@/lib/api";
import {
  ALLOCATION_STYLES,
  allocatedUnits,
  allocationOf,
  CHANNEL_LABELS,
  dueDate,
  money,
  pendingUnits,
  SUPPLY_STATUS_LABELS,
} from "@/lib/commerce";
import { customerWhatsAppLink } from "@/lib/whatsapp";
import { soldSizeLabel } from "../items";
import { orderStatusLabel } from "../status";
import type { Order } from "../types/types";
import SupplyStatusForm from "./SupplyStatusForm";

/** Separação das peças de um pedido. O pagamento é mostrado em outro quadro. */
export default function OrderPreparation({
  order,
  onChanged,
}: {
  order: Order;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  const paid = order.payment?.status === "paid";
  const allocation = allocationOf(order.items);
  const style = ALLOCATION_STYLES[allocation];
  const link = customerWhatsAppLink(order.customer, order.id);
  const channel = CHANNEL_LABELS[order.channel ?? "RETAIL"];

  async function allocate() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiFetch<{ allocated: number }>("/admin/supply/allocate", {
        method: "POST",
        body: JSON.stringify({ orderId: order.id }),
      });
      setMessage(
        result.allocated > 0
          ? `Peças separadas agora: ${result.allocated}.`
          : "Não há estoque livre para as peças pendentes deste pedido.",
      );
      await onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível separar.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-preparation className="mb-8 rounded-xl border border-white/10 p-4 sm:mb-10 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="mr-auto text-base sm:text-lg">Preparação</h3>
        <span className="rounded-full border border-white/20 px-3 py-1 text-xs">{channel}</span>
        <span className={`rounded-full border px-3 py-1 text-xs ${style.classes}`}>
          {style.label}
        </span>
      </div>

      {order.dueAt && allocation !== "complete" && (
        <p className={`mt-2 text-xs ${order.overdue ? "text-red-300" : "text-white/55"}`}>
          {order.overdue ? "Atrasado: o prazo de preparação venceu em " : "Preparar até "}
          {dueDate(order.dueAt)}
        </p>
      )}

      <ul className="mt-4 space-y-4">
        {order.items.map((item) => {
          const pending = pendingUnits(item);
          const dot =
            pending === 0
              ? "bg-emerald-400"
              : allocatedUnits(item) > 0
                ? "bg-amber-400"
                : "bg-red-400";
          return (
            <li key={item.id} className="border-b border-white/10 pb-4 text-sm">
              <p className="flex items-start gap-2">
                <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} />
                <span className="break-words">
                  {item.product.name}
                  {soldSizeLabel(item) ? ` · ${soldSizeLabel(item)}` : ""} ·{" "}
                  {CHANNEL_LABELS[item.channel ?? "RETAIL"]}
                </span>
              </p>
              <p className="mt-1 text-white/65">
                Quantidade {item.quantity} · separadas {allocatedUnits(item)} · pendentes {pending}
              </p>
              <p className="text-white/65">
                Unitário {money(item.price)}
                {item.discountCents ? ` · desconto ${money(item.discountCents / 100)} por peça` : ""}
                {" · "}subtotal {money(item.price * item.quantity)}
              </p>
              {item.supplyEvents && item.supplyEvents.length > 0 && (
                <ul className="mt-2 space-y-1 text-xs text-white/50">
                  {item.supplyEvents.map((event) => (
                    <li key={event.id}>
                      {new Date(event.createdAt).toLocaleString("pt-BR")} ·{" "}
                      {SUPPLY_STATUS_LABELS[event.status] ?? event.status}
                      {event.quantity ? ` (${event.quantity})` : ""}
                      {event.note ? ` · ${event.note}` : ""}
                    </li>
                  ))}
                </ul>
              )}
              {paid && pending > 0 && (
                <SupplyStatusForm
                  itemId={item.id}
                  status={item.supplyStatus ?? "AWAITING_SUPPLIER"}
                  onSaved={onChanged}
                />
              )}
              {paid &&
                pending === 0 &&
                item.supplyStatus !== "RESOLVED" &&
                item.supplyEvents?.some((event) => event.status !== "ALLOCATED") && (
                  <SupplyStatusForm itemId={item.id} status="RESOLVED" resolving onSaved={onChanged} />
                )}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 flex flex-wrap gap-2">
        {paid && allocation !== "complete" && (
          <button
            type="button"
            onClick={() => void allocate()}
            disabled={busy}
            className="rounded-full bg-[var(--gold)] px-4 py-2 text-sm font-medium text-black disabled:opacity-50"
          >
            {busy ? "Separando..." : "Separar pendentes"}
          </button>
        )}
        <button
          type="button"
          onClick={() => setPrinting(true)}
          className="rounded-full border border-white/25 px-4 py-2 text-sm"
        >
          Folha de conferência
        </button>
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-full border border-white/25 px-4 py-2 text-sm"
          >
            Chamar no WhatsApp
          </a>
        )}
      </div>
      {!paid && allocation !== "complete" && (
        <p className="mt-2 text-xs text-white/50">
          Peças pendentes só entram na lista de compras depois do pagamento.
        </p>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm text-[var(--gold)]">
          {message}
        </p>
      )}

      {printing && (
        <PrintView
          title={`Conferência do pedido #${order.id.slice(0, 8)}`}
          onClose={() => setPrinting(false)}
        >
          <p className="text-sm">
            {new Date(order.createdAt).toLocaleDateString("pt-BR")} · {channel} ·{" "}
            {order.customer.name} {order.customer.surname} · {order.customer.phone || "sem telefone"}
          </p>
          <p className="mb-4 text-sm">
            Pagamento: {paid ? "confirmado" : "não confirmado"} · Separação: {style.label} · Envio:{" "}
            {order.status === "shipped" || order.status === "delivered"
              ? orderStatusLabel(order.status)
              : "não enviado"}
          </p>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-black">
                <th className="py-2 pr-2">Foto</th>
                <th className="py-2 pr-2">Peça</th>
                <th className="py-2 pr-2">Tam.</th>
                <th className="py-2 pr-2 text-right">Qtd.</th>
                <th className="py-2 pr-2 text-right">Sep.</th>
                <th className="py-2 pr-2 text-right">Pend.</th>
                <th className="py-2 text-right">Conferido</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id} className="border-b border-black/20">
                  <td className="py-2 pr-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={
                        item.product.image.startsWith("/uploads")
                          ? `${process.env.NEXT_PUBLIC_API_URL}${item.product.image}`
                          : item.product.image
                      }
                      alt=""
                      className="h-14 w-12 object-cover"
                    />
                  </td>
                  <td className="py-2 pr-2">{item.product.name}</td>
                  <td className="py-2 pr-2">{soldSizeLabel(item) ?? "Único"}</td>
                  <td className="py-2 pr-2 text-right">{item.quantity}</td>
                  <td className="py-2 pr-2 text-right">{allocatedUnits(item)}</td>
                  <td className="py-2 pr-2 text-right">{pendingUnits(item)}</td>
                  <td className="py-2 text-right">☐</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PrintView>
      )}
    </div>
  );
}
