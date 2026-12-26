"use client";

import { ChevronRight } from "lucide-react";
import { Customer } from "../types/types";

type Props = {
  customers: Customer[];
  onSelect: (customer: Customer) => void;
};

function formatCurrency(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export default function CustomerTable({ customers, onSelect }: Props) {
  return (
    <ul className="card divide-y divide-[var(--line)] overflow-hidden">
      {customers.map((customer) => {
        const total =
          customer.totalSpent ??
          customer.orders.reduce((sum, order) => sum + order.total, 0);

        const orders = customer.ordersCount ?? customer.orders.length;

        return (
          <li key={customer.id}>
            <button
              type="button"
              onClick={() => onSelect(customer)}
              className="grid w-full grid-cols-[minmax(0,1fr)_auto_18px] items-center gap-x-4 px-4 py-3 text-left transition-colors hover:bg-white/[.03] sm:px-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_7rem_8rem_18px]"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium">
                  {customer.name} {customer.surname}
                </span>
                <span className="block truncate text-[13px] text-[var(--muted2)]">{customer.email}</span>
              </span>
              <span className="hidden text-sm tabular-nums text-[var(--muted)] lg:block">
                {customer.phone || "Sem telefone"}
              </span>
              <span className="hidden text-sm text-[var(--muted)] lg:block">
                {orders} {orders === 1 ? "pedido" : "pedidos"}
              </span>
              <span className="text-right text-sm font-medium tabular-nums">
                {formatCurrency(total)}
                <span className="block text-[13px] font-normal text-[var(--muted2)] lg:hidden">
                  {orders} {orders === 1 ? "pedido" : "pedidos"}
                </span>
              </span>
              <ChevronRight size={17} aria-hidden className="text-white/40" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
