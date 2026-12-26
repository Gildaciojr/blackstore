"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { notify } from "@/components/ui/feedback";
import { ChannelBadge, StatusBadge } from "@/components/ui/OrderBadges";
import Thumb from "@/components/ui/Thumb";
import { apiFetch } from "@/lib/api";
import { CHANNEL_LABELS } from "@/lib/commerce";
import { customerWhatsAppLink } from "@/lib/whatsapp";
import { nextStatusOptions, orderStatusLabel } from "../status";
import { Order } from "../types/types";
import { soldSizeLabel } from "../items";
import TrackingPanel from "./TrackingPanel";
import OrderPreparation from "./OrderPreparation";

type Props = {
  order: Order | null;
  onClose: () => void;
  onUpdated: () => Promise<void>;
};

function formatCurrency(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

/** Quadro com rótulo e valor, no lugar de linhas soltas. */
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <h3 className="section-title mb-3">{title}</h3>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1 text-sm">
      <dt className="shrink-0 text-[var(--muted2)]">{label}</dt>
      <dd className="min-w-0 break-words text-right">{children}</dd>
    </div>
  );
}

const PAYMENT_STATUS: Record<string, string> = {
  processing: "Processando",
  pending: "Aguardando",
  paid: "Confirmado",
  failed: "Recusado ou encerrado",
};

export default function OrderDetails({
  order,
  onClose,
  onUpdated,
}: Props) {

  const [saving, setSaving] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  if (!order) return null;

  const currentOrder = order;
  const statusOptions = nextStatusOptions(order.status, order.payment?.status);

  async function handleStatusChange(status: string) {
    if (saving) return;
    setSaving(true);
    setStatusError(null);

    try {
      await apiFetch(`/admin/orders/${currentOrder.id}/status/${status}`, {
        method: "PATCH",
      });

      await onUpdated();
      notify(`Pedido marcado como ${orderStatusLabel(status).toLowerCase()}.`);
    } catch (error) {
      setStatusError(
        error instanceof Error ? error.message : "Não foi possível atualizar o status.",
      );
      // A janela passa a mostrar o status que está valendo.
      await onUpdated();
    } finally {
      setSaving(false);
    }
  }

  const link = customerWhatsAppLink(order.customer, order.id);
  const address = order.address;

  return (
    <Dialog
      open
      onClose={onClose}
      width="sm:max-w-5xl"
      title={
        <span className="flex flex-wrap items-center gap-2.5">
          Pedido #{order.id.slice(0, 8)}
          <StatusBadge status={order.status} />
          <ChannelBadge channel={order.channel} />
        </span>
      }
      description={new Date(order.createdAt).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })}
    >
      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2">
          <Panel title="Cliente">
            <p className="break-words text-sm font-medium">
              {order.customer.name} {order.customer.surname}
            </p>
            <dl className="mt-1">
              <Row label="E-mail">{order.customer.email}</Row>
              <Row label="Telefone">{order.customer.phone || "Sem telefone"}</Row>
              <Row label="CPF">{order.customer.cpf || "Não informado"}</Row>
            </dl>
            {link && (
              <a href={link} target="_blank" rel="noopener noreferrer" className="btn mt-3">
                <MessageCircle size={16} aria-hidden />
                WhatsApp
              </a>
            )}
          </Panel>

          <Panel title="Entrega">
            {address ? (
              <address className="break-words text-sm not-italic leading-relaxed">
                {address.name && <span className="block font-medium">{address.name}</span>}
                {address.street}, {address.number}
                {address.complement && ` · ${address.complement}`}
                <br />
                {address.district} · {address.city}/{address.state}
                <br />
                CEP {address.zipCode}
              </address>
            ) : (
              <p className="text-sm text-[var(--muted2)]">Endereço não informado</p>
            )}
            <dl className="mt-3 border-t border-[var(--line)] pt-2">
              <Row label="Frete">{order.shippingName || order.shippingMethod || "-"}</Row>
              {order.shippingName && order.shippingMethod && (
                <Row label="Método">{order.shippingMethod}</Row>
              )}
              <Row label="Prazo">{order.shippingDeadline || "-"}</Row>
              <Row label="Valor">{formatCurrency(order.shippingPrice)}</Row>
            </dl>
          </Panel>
        </div>

        <Panel title="Itens do pedido">
          <ul className="divide-y divide-[var(--line)]">
            {order.items.map((item) => (
              <li key={item.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                <Thumb src={item.product.image} alt={item.product.name} size={96} className="h-16 w-14" />
                <div className="min-w-0 flex-1 text-sm">
                  <p className="break-words font-medium">{item.product.name}</p>
                  <p className="mt-0.5 text-[var(--muted)]">
                    {soldSizeLabel(item) && (
                      <span className="text-[var(--gold-2)]">Tamanho: {soldSizeLabel(item)} · </span>
                    )}
                    {item.quantity} × {formatCurrency(item.price)}
                  </p>
                  <p className="mt-0.5 break-all text-xs text-[var(--muted2)]">
                    {CHANNEL_LABELS[item.channel ?? "RETAIL"]}
                    {item.variantId && ` · variação ${item.variantId.slice(0, 8)}`}
                  </p>
                </div>
                <p className="shrink-0 text-sm font-medium tabular-nums">
                  {formatCurrency(item.price * item.quantity)}
                </p>
              </li>
            ))}
          </ul>
        </Panel>

        <OrderPreparation key={`prep-${order.id}`} order={order} onChanged={onUpdated} />

        <div className="grid gap-4 md:grid-cols-2">
          <Panel title="Pagamento">
            {order.payment ? (
              <dl>
                <Row label="Método">{order.payment.method}</Row>
                <Row label="Situação">
                  {PAYMENT_STATUS[order.payment.status] ?? order.payment.status}
                </Row>
                <Row label="Valor">{formatCurrency(order.payment.amount)}</Row>
                {order.payment.providerId && (
                  <Row label="ID PagBank">
                    <span className="break-all text-xs">{order.payment.providerId}</span>
                  </Row>
                )}
              </dl>
            ) : (
              <p className="text-sm text-[var(--muted2)]">Pagamento não iniciado</p>
            )}
          </Panel>

          <Panel title="Resumo financeiro">
            <dl>
              <Row label="Subtotal">{formatCurrency(order.subtotal)}</Row>
              <Row label="Frete">{formatCurrency(order.shippingPrice)}</Row>
              <div className="mt-2 flex justify-between border-t border-[var(--line)] pt-3 font-semibold">
                <dt>Total</dt>
                <dd className="tabular-nums text-[var(--gold-2)]">{formatCurrency(order.total)}</dd>
              </div>
            </dl>
          </Panel>
        </div>

        <TrackingPanel
          key={order.id}
          order={order}
          onSaved={async () => {
            await onUpdated();
            notify("Rastreio salvo.");
          }}
        />

        <Panel title="Atualizar status">
          <div className="flex flex-wrap gap-2">
            {statusOptions.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => void handleStatusChange(status)}
                disabled={saving}
                className="btn"
              >
                Marcar como {orderStatusLabel(status)}
              </button>
            ))}
          </div>

          {!statusOptions.length && (
            <p className="text-sm text-[var(--muted2)]">
              {order.payment?.status === "paid"
                ? "Não há mudança de status disponível para este pedido."
                : "Pagamento não confirmado: o pedido não pode ser preparado nem enviado."}
            </p>
          )}

          {statusError && (
            <p role="alert" className="field-error">
              {statusError}
            </p>
          )}
        </Panel>
      </div>
    </Dialog>
  );
}
