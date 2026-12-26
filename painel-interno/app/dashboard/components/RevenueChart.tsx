"use client";

import { useState } from "react";
import { money } from "@/lib/commerce";
import { type Day, PERIODS, type Sales } from "../metrics";

const short = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

/** Vendas confirmadas do período e o valor de cada dia. */
export default function RevenueChart({
  sales,
  period,
  onPeriod,
}: {
  sales: Sales;
  period: number;
  onPeriod: (days: number) => void;
}) {
  return (
    <section aria-label="Vendas do período" className="card p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="section-title">Vendas confirmadas</h2>
        <div role="group" aria-label="Período" className="flex gap-1.5">
          {PERIODS.map((option) => (
            <button
              key={option.days}
              type="button"
              className="chip !px-2.5"
              aria-pressed={period === option.days}
              onClick={() => onPeriod(option.days)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-x-8 gap-y-4 sm:grid-cols-[auto_1fr] sm:items-end">
        <div>
          <p data-sales className="text-3xl font-semibold tabular-nums sm:text-4xl">
            {money(sales.total)}
          </p>
          <p className="mt-1 text-sm text-[var(--muted2)]">
            {sales.orders} {sales.orders === 1 ? "pedido pago" : "pedidos pagos"}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm sm:justify-end">
          <div>
            <dt className="text-[var(--muted2)]">Peças no varejo</dt>
            <dd className="mt-0.5 font-medium tabular-nums">{money(sales.retail)}</dd>
          </div>
          <div>
            <dt className="text-[var(--muted2)]">Peças no atacado</dt>
            <dd className="mt-0.5 font-medium tabular-nums text-[var(--gold-2)]">
              {money(sales.wholesale)}
            </dd>
          </div>
        </dl>
      </div>

      {sales.days.length > 1 && <Bars days={sales.days} />}
    </section>
  );
}

function Bars({ days }: { days: Day[] }) {
  const [active, setActive] = useState<number | null>(null);
  const top = Math.max(...days.map((day) => day.total));
  if (top === 0) {
    return <p className="mt-8 text-sm text-[var(--muted2)]">Nenhuma venda confirmada no período.</p>;
  }
  const current = active === null ? null : days[active];
  return (
    <figure className="mt-6">
      <figcaption aria-live="polite" className="mb-2 h-5 text-[13px] tabular-nums text-[var(--muted)]">
        {current
          ? `${short.format(current.date)}: ${money(current.total)} em ${current.orders} ${current.orders === 1 ? "pedido" : "pedidos"}`
          : `Maior dia: ${money(top)}`}
      </figcaption>
      <div
        className="flex h-32 items-stretch border-b border-[var(--line-2)] sm:h-40"
        onMouseLeave={() => setActive(null)}
      >
        {days.map((day, index) => (
          <button
            key={day.key}
            type="button"
            tabIndex={-1}
            aria-label={`${short.format(day.date)}: ${money(day.total)}`}
            onMouseEnter={() => setActive(index)}
            onClick={() => setActive(index)}
            className={`flex min-w-0 flex-1 items-end ${days.length > 40 ? "px-px" : "px-[2px] sm:px-[3px]"}`}
          >
            <span
              className={`block w-full rounded-t-[3px] ${active === index ? "bg-[var(--gold-2)]" : "bg-[var(--gold)]"}`}
              style={{ height: day.total === 0 ? 0 : `max(3px, ${(day.total / top) * 100}%)` }}
            />
          </button>
        ))}
      </div>
      <div aria-hidden className="mt-2 flex justify-between text-xs tabular-nums text-[var(--muted2)]">
        <span>{short.format(days[0].date)}</span>
        <span>{short.format(days[days.length - 1].date)}</span>
      </div>
    </figure>
  );
}
