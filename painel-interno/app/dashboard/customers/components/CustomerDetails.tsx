"use client";

import Link from "next/link";
import Dialog from "@/components/ui/Dialog";
import { StatusBadge } from "@/components/ui/OrderBadges";
import { Customer } from "../types/types";
import RecoveryPanel from "./RecoveryPanel";

type Props = {
  customer: Customer | null;
  onClose: () => void;
};

function formatCurrency(value: number) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export default function CustomerDetails({
  customer,
  onClose,
}: Props) {
  if (!customer) return null;

  const totalSpent =
    customer.totalSpent ??
    customer.orders.reduce((sum, order) => sum + order.total, 0);

  return (
    <Dialog
      open
      onClose={onClose}
      width="sm:max-w-3xl"
      title={`${customer.name} ${customer.surname}`}
      description={`Cliente desde ${new Date(customer.createdAt).toLocaleDateString("pt-BR")}`}
    >
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <section className="card p-4 text-sm sm:p-5">
            <h3 className="section-title mb-3">Contato</h3>
            <p className="break-all">{customer.email}</p>
            <p className="mt-1.5 text-[var(--muted)]">{customer.phone || "Sem telefone"}</p>
          </section>

          <section className="card p-4 text-sm sm:p-5">
            <h3 className="section-title mb-3">Resumo</h3>
            <p>
              Pedidos: <b className="font-medium tabular-nums">{customer.orders.length}</b>
            </p>
            <p className="mt-1.5">
              Total gasto: <b className="font-medium tabular-nums">{formatCurrency(totalSpent)}</b>
            </p>
          </section>
        </div>

        <section className="card p-4 text-sm sm:p-5">
          <h3 className="section-title mb-3">Pedidos</h3>
          {customer.orders.length === 0 && (
            <p className="text-[var(--muted2)]">Nenhum pedido</p>
          )}
          <ul className="divide-y divide-[var(--line)]">
            {customer.orders.map((order) => (
              <li key={order.id}>
                <Link
                  href={`/dashboard/orders?pedido=${order.id}`}
                  className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 py-2 hover:text-[var(--gold-2)]"
                >
                  <span className="tabular-nums">#{order.id.slice(0, 8)}</span>
                  <StatusBadge status={order.status} />
                  <span className="ml-auto tabular-nums">{formatCurrency(order.total)}</span>
                  <span className="tabular-nums text-[var(--muted2)]">
                    {new Date(order.createdAt).toLocaleDateString("pt-BR")}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-4 text-sm sm:p-5">
          <h3 className="section-title mb-3">Endereços</h3>
          {customer.addresses.length === 0 && (
            <p className="text-[var(--muted2)]">Nenhum endereço cadastrado</p>
          )}
          <ul className="divide-y divide-[var(--line)]">
            {customer.addresses.map((addr, i) => (
              <li key={i} className="py-2.5 first:pt-0 last:pb-0">
                <p className="break-words">
                  {addr.street}, {addr.number}
                </p>
                <p className="text-[var(--muted2)]">
                  {addr.city} - {addr.state} · CEP {addr.zipCode}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <RecoveryPanel key={customer.id} customerId={customer.id} />
      </div>
    </Dialog>
  );
}
