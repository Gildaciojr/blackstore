"use client";

import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { queueOf } from "../metrics";

/** Situação dos pedidos agora, cada uma levando à lista já filtrada. */
export default function DashboardCards({ queue }: { queue: ReturnType<typeof queueOf> }) {
  const cards = [
    { label: "Aguardando pagamento", value: queue.pending, href: "/dashboard/orders?status=pending" },
    { label: "Pagos, a preparar", value: queue.paid, href: "/dashboard/orders?status=paid" },
    { label: "Em preparação", value: queue.processing, href: "/dashboard/orders?status=processing" },
    {
      label: "Aguardando fornecimento",
      value: queue.supply,
      href: "/dashboard/orders?fila=fornecimento",
      note:
        queue.overdue > 0
          ? `${queue.overdue} ${queue.overdue === 1 ? "atrasado" : "atrasados"}`
          : undefined,
    },
  ];

  return (
    <ul className="card grid grid-cols-2 overflow-hidden xl:grid-cols-4">
      {cards.map((card, index) => (
        <li
          key={card.label}
          className={`border-[var(--line)] ${index % 2 === 1 ? "border-l" : ""} ${index > 1 ? "border-t xl:border-t-0" : ""} ${index === 2 ? "xl:border-l" : ""}`}
        >
          <Link
            href={card.href}
            className="group flex h-full items-center gap-2 p-4 transition-colors hover:bg-white/[.03] sm:p-5"
          >
            <span className="min-w-0 flex-1">
              <span className="block text-2xl font-semibold tabular-nums">{card.value}</span>
              <span className="mt-1 block text-[13px] leading-snug text-[var(--muted)]">
                {card.label}
              </span>
              {card.note && <span className="mt-1 block text-[13px] text-red-300">{card.note}</span>}
            </span>
            <ChevronRight
              size={17}
              aria-hidden
              className="shrink-0 text-white/40 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--gold)]"
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}
