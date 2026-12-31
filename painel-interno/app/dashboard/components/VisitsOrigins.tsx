import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { count, share, SOURCES, type Origins } from "../visits/visits";

/** De onde as sessões chegaram no período, diante do mesmo trecho do período anterior. */
export default function VisitsOrigins({
  origins,
  failed,
}: {
  origins: Origins | undefined;
  failed: boolean;
}) {
  return (
    <div data-visits="origins" className="card min-w-0 p-4 sm:p-6">
      <h3 className="section-title">Origem dos acessos</h3>
      <p className="mt-0.5 text-[13px] text-[var(--muted2)]">
        Sessões do período escolhido no gráfico, pela chegada à loja
      </p>
      {!origins ? (
        failed ? (
          <p className="mt-6 text-sm text-[var(--muted2)]">Sem leitura deste período agora.</p>
        ) : (
          <div role="status" aria-label="Carregando origens" className="skeleton mt-5 h-52" />
        )
      ) : origins.total === 0 ? (
        <p className="mt-6 text-sm text-[var(--muted2)]">Nenhuma sessão neste período.</p>
      ) : (
        <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <ul className="space-y-4">
            {[...origins.sources]
              .sort((a, b) => b.sessions - a.sessions)
              .map((row) => {
                const part = (row.sessions / origins.total) * 100;
                return (
                  <li key={row.source} data-source={row.source}>
                    <div className="flex items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1 truncate">{SOURCES[row.source]}</span>
                      <Change now={row.sessions} before={row.previous} />
                      <span className="shrink-0 tabular-nums text-[var(--muted2)]">
                        {count(row.sessions)}
                      </span>
                      <strong className="w-12 shrink-0 text-right font-semibold tabular-nums">
                        {share(part)}
                      </strong>
                    </div>
                    <div
                      aria-hidden
                      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/[.07]"
                    >
                      <div
                        className="h-full rounded-full bg-[var(--gold)] transition-[width] duration-500"
                        style={{ width: `${part}%` }}
                      />
                    </div>
                    {row.paid + row.organic > 0 && (
                      <p className="mt-1 text-xs text-[var(--muted2)]">
                        Pagas: {count(row.paid)} · Orgânicas: {count(row.organic)}
                      </p>
                    )}
                  </li>
                );
              })}
          </ul>
          <div className="min-w-0">
            <h4 className="text-[13px] font-medium text-[var(--muted)]">Campanhas</h4>
            {origins.campaigns.length === 0 ? (
              <p className="mt-2 text-[13px] text-[var(--muted2)]">
                Nenhuma campanha identificada. Use utm_campaign nos links dos anúncios.
              </p>
            ) : (
              <ul className="mt-2 space-y-2 text-[13px]">
                {origins.campaigns.map((row) => (
                  <li key={row.campaign} className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 break-all">{row.campaign}</span>
                    {row.paid > 0 && (
                      <span className="shrink-0 text-xs text-[var(--muted2)]">
                        Pagas: {count(row.paid)}
                      </span>
                    )}
                    <strong className="shrink-0 tabular-nums">{count(row.sessions)}</strong>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      <p className="hint mt-4">
        Direto reúne quem chegou sem site de origem, como links abertos por alguns aplicativos.
        Pago só aparece quando o link do anúncio informa.
      </p>
    </div>
  );
}

function Change({ now, before }: { now: number; before: number | null }) {
  if (!before || now === before) return null;
  const up = now > before;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-0.5 text-xs font-medium tabular-nums ${up ? "text-emerald-300" : "text-red-300"}`}
    >
      <Icon size={13} aria-hidden />
      {share((Math.abs(now - before) / before) * 100)}
      <span className="sr-only">{up ? " a mais" : " a menos"}</span>
    </span>
  );
}
