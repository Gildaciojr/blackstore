export const ORDER_STATUS_LABELS: Record<string, string> = {
  pending: "Aguardando pagamento",
  processing: "Em preparação",
  paid: "Pago",
  shipped: "Enviado",
  delivered: "Entregue",
  canceled: "Cancelado",
  cancelled: "Cancelado",
};

/** Espelha as transições aceitas pela API (que continua sendo quem decide). */
const NEXT_STATUS: Record<string, string[]> = {
  paid: ["processing", "shipped"],
  processing: ["shipped"],
  shipped: ["delivered", "processing"],
  delivered: ["shipped"],
};

export function orderStatusLabel(status: string): string {
  return ORDER_STATUS_LABELS[status] ?? status;
}

export function nextStatusOptions(status: string, paymentStatus?: string): string[] {
  return paymentStatus === "paid" ? (NEXT_STATUS[status] ?? []) : [];
}
