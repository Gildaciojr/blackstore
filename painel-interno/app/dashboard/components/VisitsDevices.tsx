import { HelpCircle, Monitor, Smartphone, Tablet, type LucideIcon } from "lucide-react";
import { count, share, type Device, type Series } from "../visits/visits";

const DEVICES: Record<Device, { label: string; icon: LucideIcon }> = {
  MOBILE: { label: "Celular", icon: Smartphone },
  DESKTOP: { label: "Computador", icon: Monitor },
  TABLET: { label: "Tablet", icon: Tablet },
  OTHER: { label: "Outros ou desconhecidos", icon: HelpCircle },
};

/** De onde as sessões do período vieram. O celular, foco das campanhas, vem primeiro. */
export default function VisitsDevices({
  series,
  failed,
}: {
  series: Series | undefined;
  failed: boolean;
}) {
  const total = series?.devices.reduce((sum, { sessions }) => sum + sessions, 0) ?? 0;
  return (
    <div className="card min-w-0 p-4 sm:p-6">
      <h3 className="section-title">Aparelhos</h3>
      <p className="mt-0.5 text-[13px] text-[var(--muted2)]">
        Sessões do período, classificação aproximada
      </p>
      {!series ? (
        failed ? (
          <p className="mt-6 text-sm text-[var(--muted2)]">Sem leitura deste período agora.</p>
        ) : (
          <div role="status" aria-label="Carregando aparelhos" className="skeleton mt-5 h-44" />
        )
      ) : total === 0 ? (
        <p className="mt-6 text-sm text-[var(--muted2)]">Nenhuma sessão neste período.</p>
      ) : (
        <ul className="mt-5 space-y-5">
          {series.devices.map(({ device, sessions }) => {
            const { label, icon: Icon } = DEVICES[device];
            const part = (sessions / total) * 100;
            return (
              <li key={device} data-device={device}>
                <div className="flex items-center gap-2.5 text-sm">
                  <Icon
                    size={17}
                    aria-hidden
                    className="shrink-0 text-[var(--gold)]"
                    strokeWidth={1.6}
                  />
                  <span className="min-w-0 flex-1">{label}</span>
                  <span className="shrink-0 tabular-nums text-[var(--muted2)]">
                    {count(sessions)}
                  </span>
                  <strong className="w-12 shrink-0 text-right font-semibold tabular-nums">
                    {share(part)}
                  </strong>
                </div>
                <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[.07]">
                  <div
                    className="h-full rounded-full bg-[var(--gold)] transition-[width] duration-500"
                    style={{ width: `${part}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
