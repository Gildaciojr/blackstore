import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import {
  count,
  METRICS,
  share,
  type Metric,
  type Online,
  type Period,
  type Summary,
} from "../visits/visits";

const CARDS = [
  { key: "day", label: "Visitantes hoje", against: "ontem" },
  { key: "week", label: "Visitantes nesta semana", against: "na semana anterior" },
  { key: "month", label: "Visitantes neste mês", against: "no mês anterior" },
] as const;

/** Visitantes do dia, da semana e do mês, cada um diante do mesmo trecho do período anterior. */
export default function VisitsCards({
  summary,
  online,
}: {
  summary: Summary;
  online: Online | undefined;
}) {
  return (
    <ul className="grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 xl:grid-cols-4">
      {CARDS.map(({ key, label, against }) => (
        <li key={key} data-visits={key} className="card flex flex-col p-4 sm:p-5">
          <p className="text-[13px] text-[var(--muted)]">{label}</p>
          <p className="mt-1.5 text-3xl font-semibold tabular-nums">
            {count(summary[key].current.visitors)}
          </p>
          <Against period={summary[key]} against={against} />
          <dl className="mt-auto space-y-1.5 pt-4 text-[13px]">
            {METRICS.slice(1).map(({ value, label: name }) => (
              <div key={value} className="flex items-center justify-between gap-2">
                <dt className="text-[var(--muted2)]">{name}</dt>
                <dd className="flex items-center gap-2 font-medium tabular-nums">
                  {count(summary[key].current[value])}
                  <Change period={summary[key]} metric={value} />
                </dd>
              </div>
            ))}
          </dl>
        </li>
      ))}
      <li data-visits="online" className="card flex flex-col p-4 sm:p-5">
        <p className="text-[13px] text-[var(--muted)]">Online agora</p>
        <p className="mt-1.5 flex items-center gap-2.5 text-3xl font-semibold tabular-nums">
          {online ? count(online.online) : "—"}
          {online && online.online > 0 && (
            <span aria-hidden className="relative flex h-2.5 w-2.5">
              <span className="absolute inset-0 animate-ping rounded-full bg-emerald-400/60 motion-reduce:hidden" />
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </span>
          )}
        </p>
        <p className="mt-auto pt-4 text-[13px] leading-snug text-[var(--muted2)]">
          Estimativa de visitantes com atividade nos últimos {online?.minutes ?? 5} minutos.
        </p>
      </li>
    </ul>
  );
}

function Against({ period, against }: { period: Period; against: string }) {
  return (
    <p className="mt-1.5 flex min-h-5 flex-wrap items-center gap-x-1.5 text-[13px] leading-snug text-[var(--muted2)]">
      {!period.previous ? (
        "Ainda sem histórico para comparar"
      ) : period.previous.visitors === 0 ? (
        `Nenhum visitante ${against}, até o mesmo ponto`
      ) : (
        <>
          <Change period={period} metric="visitors" />
          <span>
            vs. {count(period.previous.visitors)} {against}, até o mesmo ponto
          </span>
        </>
      )}
    </p>
  );
}

/** Cor, seta e texto dizem a mesma coisa. Sem base de comparação, nada é inventado. */
function Change({ period, metric }: { period: Period; metric: Metric }) {
  const before = period.previous?.[metric];
  if (!before) return null;
  const change = ((period.current[metric] - before) / before) * 100;
  if (Math.abs(change) < 0.05) {
    return (
      <span className="inline-flex items-center gap-0.5 text-[13px] font-medium text-[var(--muted)]">
        <Minus size={13} aria-hidden /> igual
      </span>
    );
  }
  const up = change > 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={`inline-flex items-center gap-0.5 text-[13px] font-medium tabular-nums ${up ? "text-emerald-300" : "text-red-300"}`}
    >
      <Icon size={14} aria-hidden />
      {share(Math.abs(change))}
      <span className="sr-only">{up ? " a mais" : " a menos"}</span>
    </span>
  );
}
