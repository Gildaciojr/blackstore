"use client";

import { useId, useState, type KeyboardEvent, type PointerEvent } from "react";
import {
  count,
  longLabel,
  METRICS,
  RANGES,
  scaleTop,
  shortLabel,
  type Metric,
  type Range,
  type Series,
} from "../visits/visits";

const PLOT = "h-44 sm:h-56";

/** Evolução dos acessos: uma medida por vez, no período escolhido. */
export default function VisitsChart({
  series,
  failed,
  range,
  onRange,
}: {
  series: Series | undefined;
  failed: boolean;
  range: Range;
  onRange: (range: Range) => void;
}) {
  const [metric, setMetric] = useState<Metric>("visitors");
  const { one, many } = METRICS.find(({ value }) => value === metric) ?? METRICS[0];
  const total = series?.totals[metric] ?? 0;

  return (
    <div className="card min-w-0 p-4 sm:p-6">
      <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center 2xl:justify-between">
        <div role="group" aria-label="Período das visitas" className="flex flex-wrap gap-1.5">
          {RANGES.map((option) => (
            <button
              key={option.value}
              type="button"
              className="chip !px-2.5"
              aria-pressed={range === option.value}
              onClick={() => onRange(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Medida do gráfico" className="flex flex-wrap gap-1.5">
          {METRICS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="chip !px-2.5"
              aria-pressed={metric === option.value}
              onClick={() => setMetric(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {!series ? (
        failed ? (
          <p className="mt-8 text-sm text-[var(--muted2)]">Sem leitura deste período agora.</p>
        ) : (
          <div role="status" aria-label="Carregando gráfico" className={`skeleton mt-5 ${PLOT}`} />
        )
      ) : (
        <>
          <p className="mt-5 text-sm text-[var(--muted2)]">
            <strong
              data-visits-total
              className="mr-1.5 text-3xl font-semibold tabular-nums text-white"
            >
              {count(total)}
            </strong>
            {total === 1 ? one : many} no período
          </p>
          {total === 0 ? (
            <p className={`flex items-center text-sm text-[var(--muted2)] ${PLOT}`}>
              Nenhuma visita registrada neste período.
            </p>
          ) : (
            <Plot key={`${series.range}:${metric}`} series={series} metric={metric} />
          )}
          {metric === "visitors" && series.points.length > 1 && total > 0 && (
            <p className="hint">
              Quem volta em outro dia conta uma vez no total. Por isso, ele pode ser menor que a
              soma dos pontos.
            </p>
          )}
          {series.anonymous.views > 0 && (
            <p className="hint">
              Sem identificação, por escolha de privacidade: {count(series.anonymous.visits)}{" "}
              {series.anonymous.visits === 1 ? "acesso" : "acessos"} e{" "}
              {count(series.anonymous.views)}{" "}
              {series.anonymous.views === 1 ? "visualização" : "visualizações"}. Entram só em
              Visualizações.
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Plot({ series, metric }: { series: Series; metric: Metric }) {
  const { points, unit } = series;
  const [active, setActive] = useState<number | null>(null);
  const fill = useId();
  const { label, one, many } = METRICS.find(({ value }) => value === metric) ?? METRICS[0];

  const top = scaleTop(Math.max(...points.map((point) => point[metric])));
  const last = points.length - 1;
  const x = (index: number) => (last === 0 ? 50 : (index / last) * 100);
  const y = (index: number) => 100 - (points[index][metric] / top) * 100;
  const line = points.map((_, index) => `${index ? "L" : "M"}${x(index)} ${y(index)}`).join("");

  const amount = (value: number) => `${count(value)} ${value === 1 ? one : many}`;
  const current = active === null ? null : points[Math.min(active, last)];
  const place = active === null ? 0 : Math.min(active, last);

  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientX - box.left) / box.width;
    setActive(Math.min(last, Math.max(0, Math.round(ratio * last))));
  };
  const move = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1, Home: -last, End: last }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    setActive(Math.min(last, Math.max(0, (active ?? (step < 0 ? last + 1 : -1)) + step)));
  };

  /** Poucas datas no eixo, espaçadas por igual e sempre com a primeira e a última. */
  const gaps = [3, 2].find((value) => last % value === 0) ?? (last > 8 ? 3 : 1);
  const ticks = [
    ...new Set(Array.from({ length: gaps + 1 }, (_, i) => Math.round((i * last) / gaps))),
  ];

  return (
    <figure className="mt-5">
      <div className="flex gap-2">
        <div
          aria-hidden
          className={`relative w-9 shrink-0 text-right text-xs tabular-nums text-[var(--muted2)] ${PLOT}`}
        >
          {[1, 0.5, 0].map((part) => (
            <span
              key={part}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${(1 - part) * 100}%` }}
            >
              {compact.format(top * part)}
            </span>
          ))}
        </div>
        {/* Toque, mouse ou setas do teclado escolhem o ponto. */}
        <div
          role="slider"
          tabIndex={0}
          aria-label={`${label} por ${unit === "hour" ? "hora" : "dia"}`}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={active ?? last}
          aria-valuetext={`${longLabel(points[active ?? last].at, unit)}: ${amount(points[active ?? last][metric])}`}
          onPointerDown={pick}
          onPointerMove={pick}
          onPointerLeave={(event) => event.pointerType === "mouse" && setActive(null)}
          onKeyDown={move}
          onBlur={() => setActive(null)}
          className={`relative min-w-0 flex-1 cursor-crosshair touch-pan-y ${PLOT}`}
        >
          {[0, 50, 100].map((at) => (
            <span
              key={at}
              aria-hidden
              className={`absolute inset-x-0 h-px ${at === 100 ? "bg-[var(--line-2)]" : "bg-[var(--line)]"}`}
              style={{ top: `${at}%` }}
            />
          ))}
          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
          >
            <defs>
              <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--gold)" stopOpacity=".28" />
                <stop offset="1" stopColor="var(--gold)" stopOpacity="0" />
              </linearGradient>
            </defs>
            {last > 0 && (
              <>
                <path d={`${line}L100 100L0 100Z`} fill={`url(#${fill})`} />
                <path
                  d={line}
                  fill="none"
                  stroke="var(--gold)"
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </svg>
          {(current || last === 0) && (
            <>
              <span
                aria-hidden
                className="absolute inset-y-0 w-px bg-white/25"
                style={{ left: `${x(place)}%` }}
              />
              <span
                aria-hidden
                className="absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--gold)] ring-2 ring-[var(--surface)]"
                style={{ left: `${x(place)}%`, top: `${y(place)}%` }}
              />
            </>
          )}
          {current && (
            // Preso às bordas, e do lado oposto ao ponto: não sai do gráfico nem o esconde.
            <div
              data-visits-tooltip
              className={`pointer-events-none absolute z-10 w-max max-w-[11rem] rounded-lg border border-[var(--line-2)] bg-[var(--surface-3)] px-3 py-2 text-[13px] shadow-lg ${y(place) < 45 ? "bottom-2" : "top-0"}`}
              style={{ left: `${x(place)}%`, transform: `translateX(-${x(place)}%)` }}
            >
              <p className="text-[var(--muted)]">{longLabel(current.at, unit)}</p>
              <p className="mt-0.5 font-semibold tabular-nums">{amount(current[metric])}</p>
            </div>
          )}
        </div>
      </div>
      <div
        aria-hidden
        className="relative ml-11 mt-2 h-4 text-xs tabular-nums text-[var(--muted2)]"
      >
        {ticks.map((index) => (
          <span
            key={index}
            className="absolute whitespace-nowrap"
            style={{ left: `${x(index)}%`, transform: `translateX(-${x(index)}%)` }}
          >
            {shortLabel(points[index].at, unit)}
          </span>
        ))}
      </div>
      <details className="mt-3 text-sm">
        <summary className="w-fit py-1 text-[13px] text-[var(--muted)] hover:text-white">
          Ver em tabela
        </summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-[var(--line)]">
          <table className="data-table tabular-nums">
            <thead>
              <tr>
                <th>{unit === "hour" ? "Hora" : "Dia"}</th>
                <th className="!text-right">Visitantes</th>
                <th className="!text-right">Sessões</th>
                <th className="!text-right">
                  <span className="sm:hidden">Páginas</span>
                  <span className="hidden sm:inline">Visualizações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((point) => (
                <tr key={point.at}>
                  <td className="whitespace-nowrap">{shortLabel(point.at, unit)}</td>
                  <td className="text-right">{count(point.visitors)}</td>
                  <td className="text-right">{count(point.sessions)}</td>
                  <td className="text-right">{count(point.views)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
