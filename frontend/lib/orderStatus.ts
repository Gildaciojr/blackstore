/** Pagamento e entrega são situações distintas; só o que o sistema registra é exibido. */

const PAYMENT: Record<string, string> = {
  pending: "Aguardando pagamento",
  processing: "Pagamento em processamento",
  paid: "Pagamento confirmado",
  failed: "Pagamento não aprovado",
  canceled: "Cancelado",
  cancelled: "Cancelado",
};

const DELIVERY: Record<string, string> = {
  paid: "Aguardando preparação",
  processing: "Em preparação",
  shipped: "Enviado",
  delivered: "Entregue",
  canceled: "Cancelado",
  cancelled: "Cancelado",
};

const ORDER: Record<string, string> = {
  pending: "Aguardando pagamento",
  paid: "Pagamento confirmado",
  processing: "Em preparação",
  shipped: "Enviado",
  delivered: "Entregue",
  canceled: "Cancelado",
  cancelled: "Cancelado",
};

const TONES: Record<string, string> = {
  paid: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  shipped: "border-sky-400/30 bg-sky-400/10 text-sky-300",
  delivered: "border-green-400/30 bg-green-400/10 text-green-300",
  canceled: "border-red-400/30 bg-red-400/10 text-red-300",
  cancelled: "border-red-400/30 bg-red-400/10 text-red-300",
};

const key = (status?: string | null) => (status ?? "").toLowerCase();

export const orderStatusLabel = (status?: string | null) =>
  ORDER[key(status)] ?? (status || "Em processamento");

export const orderStatusClasses = (status?: string | null) =>
  TONES[key(status)] ?? "border-[var(--gold)]/30 bg-[var(--gold)]/10 text-[var(--gold)]";

export const paymentStatusLabel = (status?: string | null) =>
  status ? (PAYMENT[key(status)] ?? status) : "Não informado";

export const deliveryStatusLabel = (orderStatus?: string | null) =>
  DELIVERY[key(orderStatus)] ?? "Ainda não iniciada";

export type OrderEvent = {
  id: string;
  status: string;
  carrier: string | null;
  trackingCode: string | null;
  createdAt: string;
};

export type TimelineEntry = { id: string; title: string; detail?: string; at: string };

/**
 * Pedido criado e o que a loja registrou. Nada é deduzido: pedidos anteriores a
 * este registro mostram apenas a criação.
 */
export function orderTimeline(createdAt: string, events: OrderEvent[] = []): TimelineEntry[] {
  return [
    { id: "created", title: "Pedido realizado", at: createdAt },
    ...events.map((event) => ({
      id: event.id,
      title:
        event.status === "tracking"
          ? event.trackingCode
            ? "Código de rastreamento informado"
            : "Dados de envio atualizados"
          : orderStatusLabel(event.status),
      detail:
        event.status === "tracking"
          ? [event.carrier, event.trackingCode].filter(Boolean).join(" · ") || undefined
          : undefined,
      at: event.createdAt,
    })),
  ];
}
