"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { LoadError } from "@/components/ui/states";
import { useResource } from "@/lib/resource";
import { usePolling } from "../visits/usePolling";
import { sinceLabel, type Online, type Origins, type Range, type Series, type Summary } from "../visits/visits";
import VisitsCards from "./VisitsCards";
import VisitsChart from "./VisitsChart";
import VisitsDevices from "./VisitsDevices";
import VisitsOrigins from "./VisitsOrigins";

const ONLINE_EVERY_MS = 30_000;
const TOTALS_EVERY_MS = 60_000;

/** Central de visitas: leituras próprias, sem depender dos pedidos nem atrasar o restante. */
export default function VisitsPanel() {
  const [range, setRange] = useState<Range>("7d");
  const summary = useResource<Summary>("/admin/visits");
  const online = useResource<Online>("/admin/visits/online");
  const series = useResource<Series>(`/admin/visits/series?range=${range}`);
  const origins = useResource<Origins>(`/admin/visits/origins?range=${range}`);
  usePolling(origins.refresh, TOTALS_EVERY_MS);
  usePolling(online.refresh, ONLINE_EVERY_MS);
  usePolling(summary.refresh, TOTALS_EVERY_MS);
  usePolling(series.refresh, TOTALS_EVERY_MS);

  const failure = summary.error ?? series.error ?? origins.error ?? online.error;
  const loading = summary.loading || series.loading || origins.loading || online.loading;
  const refresh = () => {
    void summary.refresh();
    void online.refresh();
    void series.refresh();
    void origins.refresh();
  };

  return (
    <section aria-labelledby="visitas-titulo" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 id="visitas-titulo" className="section-title">
            Visitas da loja
          </h2>
          <p className="mt-0.5 text-[13px] text-[var(--muted2)]">
            Atualiza sozinha, no horário de Brasília
            {summary.data && `. ${sinceLabel(summary.data.since)}`}
          </p>
        </div>
        <button type="button" onClick={refresh} disabled={loading} className="btn shrink-0">
          <RefreshCw size={16} aria-hidden className={loading ? "animate-spin" : undefined} />
          Atualizar
        </button>
      </div>

      {failure && (
        <LoadError
          message={failure}
          stale={summary.data !== undefined || series.data !== undefined}
          onRetry={refresh}
        />
      )}

      {summary.data ? (
        <VisitsCards summary={summary.data} online={online.data} />
      ) : (
        !summary.error && (
          <div role="status" aria-label="Carregando visitas" className="skeleton h-44" />
        )
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)]">
        <VisitsChart
          series={series.data}
          failed={series.error !== null}
          range={range}
          onRange={setRange}
        />
        <VisitsDevices series={series.data} failed={series.error !== null} />
      </div>

      <VisitsOrigins origins={origins.data} failed={origins.error !== null} />
    </section>
  );
}
