"use client";

import { MessageCircle } from "lucide-react";
import {
  AllocationBadge,
  ChannelBadge,
  isCanceled,
  StatusBadge,
} from "@/components/ui/OrderBadges";
import Thumb from "@/components/ui/Thumb";
import { allocatedUnits, dueDate } from "@/lib/commerce";
import { useMedia } from "@/lib/useMedia";
import { customerWhatsAppLink } from "@/lib/whatsapp";
import { Order } from "../types/types";

type Props = {
  orders: Order[];
  onSelect: (order: Order) => void;
};

function formatCurrency(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

const units = (order: Order) => order.items.reduce((sum, item) => sum + item.quantity, 0);
const ready = (order: Order) =>
  order.items.reduce((sum, item) => sum + Math.min(item.quantity, allocatedUnits(item)), 0);

const when = (value: string) =>
  new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

function Preparation({ order }: { order: Order }) {
  if (isCanceled(order.status)) return null;
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <AllocationBadge items={order.items} />
      {order.overdue && (
        <span data-overdue className="badge border-red-400/60 bg-red-400/15 text-red-300">
          Atrasado{order.dueAt ? ` desde ${dueDate(order.dueAt).slice(0, 5)}` : ""}
        </span>
      )}
    </span>
  );
}

function WhatsApp({ order }: { order: Order }) {
  const link = customerWhatsAppLink(order.customer, order.id);
  if (!link) return null;
  return (
    <a
      href={link}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(event) => event.stopPropagation()}
      aria-label={`Chamar ${order.customer.name} no WhatsApp`}
      title="Chamar no WhatsApp"
      className="icon-btn"
    >
      <MessageCircle size={18} aria-hidden />
    </a>
  );
}

export default function OrderTable({ orders, onSelect }: Props) {
  const wide = useMedia("(min-width: 1180px)");

  if (!wide) {
    return (
      <ul className="grid gap-2.5 md:grid-cols-2">
        {orders.map((order) => (
          <li key={order.id} className="card flex items-stretch overflow-hidden">
            <button
              type="button"
              data-order-row={order.id}
              onClick={() => onSelect(order)}
              className="min-w-0 flex-1 p-3.5 text-left"
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate font-medium">
                  {order.customer.name} {order.customer.surname}
                </span>
                <span className="shrink-0 font-medium tabular-nums">
                  {formatCurrency(order.total)}
                </span>
              </span>
              <span className="mt-0.5 block text-[13px] tabular-nums text-[var(--muted2)]">
                #{order.id.slice(0, 8)} · {when(order.createdAt)} · {units(order)}{" "}
                {units(order) === 1 ? "peça" : "peças"}
              </span>
              <span className="mt-2.5 flex flex-wrap gap-1.5">
                <StatusBadge status={order.status} />
                <ChannelBadge channel={order.channel} />
                <Preparation order={order} />
              </span>
            </button>
            <span className="flex items-center border-l border-[var(--line)] empty:hidden">
              <WhatsApp order={order} />
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="card overflow-x-auto">
      <table className="data-table">
        <thead>
          <tr>
            <th>Pedido</th>
            <th>Cliente</th>
            <th>Peças separadas</th>
            <th>Situação</th>
            <th>Canal</th>
            <th className="!text-right">Total</th>
            <th>
              <span className="sr-only">Contato</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id} onClick={() => onSelect(order)} className="cursor-pointer">
              <td>
                <span className="flex items-center gap-3">
                  <Thumb src={order.items[0]?.product?.image ?? ""} size={96} className="h-12 w-11" />
                  <span>
                    <button
                      type="button"
                      data-order-row={order.id}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelect(order);
                      }}
                      className="font-medium tabular-nums hover:text-[var(--gold-2)]"
                    >
                      #{order.id.slice(0, 8)}
                    </button>
                    <span className="block text-[13px] tabular-nums text-[var(--muted2)]">
                      {when(order.createdAt)}
                    </span>
                  </span>
                </span>
              </td>
              <td className="max-w-56">
                <span className="block truncate">
                  {order.customer.name} {order.customer.surname}
                </span>
                <span className="block truncate text-[13px] text-[var(--muted2)]">
                  {order.customer.email}
                </span>
              </td>
              <td>
                <span className="mb-1 block tabular-nums">
                  {isCanceled(order.status) ? units(order) : `${ready(order)} de ${units(order)}`}
                </span>
                <Preparation order={order} />
              </td>
              <td>
                <StatusBadge status={order.status} />
                <span className="mt-1 block text-[13px] text-[var(--muted2)]">
                  {order.payment?.method || "Sem pagamento"}
                </span>
              </td>
              <td>
                <ChannelBadge channel={order.channel} />
              </td>
              <td className="text-right font-medium tabular-nums">{formatCurrency(order.total)}</td>
              <td className="!pl-0">
                <WhatsApp order={order} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
