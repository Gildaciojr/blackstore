import { pendingUnits } from "@/lib/commerce";
import type { Order } from "./orders/types/types";

/** Tudo aqui sai dos pedidos gravados: nenhuma estimativa, meta ou projeção. */

export const PERIODS = [
  { days: 1, label: "Hoje" },
  { days: 7, label: "7 dias" },
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
] as const;

export type Day = { key: string; date: Date; total: number; orders: number };

export type Sales = {
  total: number;
  orders: number;
  /** Valor das peças por canal, já com o desconto de atacado; sem frete nem cupom. */
  retail: number;
  wholesale: number;
  days: Day[];
};

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
const keyOf = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const isPaid = (order: Order) => order.payment?.status === "paid" && !/^cancell?ed$/.test(order.status);

/** Vendas com pagamento confirmado no período. Pedidos antigos sem data de pagamento usam a da compra. */
export function salesOf(orders: Order[], days: number, now = new Date()): Sales {
  const today = startOfDay(now);
  const list: Day[] = Array.from({ length: days }, (_, index) => {
    const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1 + index);
    return { key: keyOf(date), date, total: 0, orders: 0 };
  });
  const byKey = new Map(list.map((day) => [day.key, day]));
  const sales: Sales = { total: 0, orders: 0, retail: 0, wholesale: 0, days: list };

  for (const order of orders) {
    if (!isPaid(order)) continue;
    const day = byKey.get(keyOf(new Date(order.paidAt ?? order.createdAt)));
    if (!day) continue;
    day.total += order.total;
    day.orders += 1;
    sales.total += order.total;
    sales.orders += 1;
    for (const item of order.items) {
      const value = item.price * item.quantity;
      if (item.channel === "WHOLESALE") sales.wholesale += value;
      else sales.retail += value;
    }
  }
  return sales;
}

/** Peças já pagas que ainda não foram separadas. */
export const waitingSupply = (order: Order) =>
  ["paid", "processing"].includes(order.status) &&
  order.payment?.status === "paid" &&
  order.items.some((item) => pendingUnits(item) > 0);

export function queueOf(orders: Order[]) {
  return {
    pending: orders.filter((order) => order.status === "pending").length,
    paid: orders.filter((order) => order.status === "paid").length,
    processing: orders.filter((order) => order.status === "processing").length,
    supply: orders.filter(waitingSupply).length,
    overdue: orders.filter((order) => order.overdue).length,
  };
}
