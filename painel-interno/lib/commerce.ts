/** Nomes e cores da operação sob encomenda. O estado do pagamento é outra informação. */

export type SalesChannel = "RETAIL" | "WHOLESALE";
export type OrderChannel = SalesChannel | "MIXED";

export type CommerceRules = {
  enabled: boolean;
  wholesaleMinPieces: number;
  wholesaleDiscountCents: number;
  preparationMinDays: number;
  preparationMaxDays: number;
};

export type SupplyEvent = {
  id: string;
  status: string;
  quantity?: number | null;
  note?: string | null;
  actor: string;
  createdAt: string;
};

export const CHANNEL_LABELS: Record<OrderChannel, string> = {
  RETAIL: "Varejo",
  WHOLESALE: "Atacado",
  MIXED: "Misto",
};

export const SUPPLY_STATUS_LABELS: Record<string, string> = {
  AWAITING_SUPPLIER: "Aguardando fornecedor",
  SUPPLIER_CONFIRMED: "Fornecimento confirmado",
  RECEIVED: "Mercadoria recebida",
  SUPPLIER_UNAVAILABLE: "Indisponibilidade no fornecedor",
  CONTACT_CUSTOMER: "Cliente precisa ser contatado",
  RESOLVED: "Pendência resolvida",
  ALLOCATED: "Peças separadas",
};

export const SUPPLY_STATUS_OPTIONS = [
  "AWAITING_SUPPLIER",
  "SUPPLIER_CONFIRMED",
  "RECEIVED",
  "SUPPLIER_UNAVAILABLE",
  "CONTACT_CUSTOMER",
] as const;

type AllocatedItem = {
  quantity: number;
  allocatedQuantity?: number | null;
};

/** Pedidos anteriores não registram a separação: tudo foi reservado na compra. */
export const allocatedUnits = (item: AllocatedItem) => item.allocatedQuantity ?? item.quantity;

/** Só a separação física encerra a pendência; situação e anotações não. */
export const pendingUnits = (item: AllocatedItem) =>
  Math.max(0, item.quantity - allocatedUnits(item));

export type Allocation = "complete" | "partial" | "waiting";

export function allocationOf(items: AllocatedItem[]): Allocation {
  if (items.every((item) => pendingUnits(item) === 0)) return "complete";
  return items.some((item) => allocatedUnits(item) > 0) ? "partial" : "waiting";
}

export const ALLOCATION_STYLES: Record<Allocation, { label: string; classes: string }> = {
  complete: {
    label: "Peças completas",
    classes: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  },
  partial: {
    label: "Separação parcial",
    classes: "border-amber-400/30 bg-amber-400/10 text-amber-300",
  },
  waiting: {
    label: "Aguardando fornecimento",
    classes: "border-red-400/30 bg-red-400/10 text-red-300",
  },
};

export const money = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Último dia do prazo, no horário de Brasília. */
export const dueDate = (value: string) =>
  new Date(value).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
