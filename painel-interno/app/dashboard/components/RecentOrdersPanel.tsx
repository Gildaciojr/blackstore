"use client";

import Link from "next/link";
import { AllocationBadge, ChannelBadge, StatusBadge } from "@/components/ui/OrderBadges";
import { money } from "@/lib/commerce";
import { waitingSupply } from "../metrics";
import type { Order } from "../orders/types/types";

export default function RecentOrdersPanel({ orders }: { orders: Order[] }) {
  return (
    <section aria-label="Pedidos recentes" className="card overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 sm:px-6 sm:pt-5">
        <h2 className="section-title">Pedidos recentes</h2>
        <Link href="/dashboard/orders" className="btn btn-quiet -mr-3 !text-[var(--gold)]">
          Ver todos
        </Link>
      </div>
      {orders.length === 0 ? (
        <p className="px-6 pb-6 pt-3 text-sm text-[var(--muted2)]">Nenhum pedido ainda.</p>
      ) : (
        <ul className="mt-2 divide-y divide-[var(--line)] border-t border-[var(--line)]">
          {orders.map((order) => (
            <li key={order.id}>
              <Link
                href={`/dashboard/orders?pedido=${order.id}`}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[.03] sm:px-6"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">
                    {order.customer.name} {order.customer.surname}
                  </span>
                  <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <StatusBadge status={order.status} />
                    {(order.channel ?? "RETAIL") !== "RETAIL" && <ChannelBadge channel={order.channel} />}
                    {waitingSupply(order) && <AllocationBadge items={order.items} />}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-medium tabular-nums">{money(order.total)}</span>
                  <span className="mt-1 block text-[13px] tabular-nums text-[var(--muted2)]">
                    {new Date(order.createdAt).toLocaleDateString("pt-BR", {
                      day: "2-digit",
                      month: "2-digit",
                    })}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
