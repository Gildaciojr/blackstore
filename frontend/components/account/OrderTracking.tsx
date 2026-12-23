"use client";

import { useState } from "react";
import { ExternalLink, Truck } from "lucide-react";
import { copyText } from "@/lib/clipboard";
import { deliveryStatusLabel, orderTimeline, type OrderEvent } from "@/lib/orderStatus";

type Props = {
  status: string;
  createdAt: string;
  events?: OrderEvent[];
  carrier?: string | null;
  trackingCode?: string | null;
  trackingUrl?: string | null;
};

const dateTime = (value: string) =>
  new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export default function OrderTracking(props: Props) {
  const [copied, setCopied] = useState<string | null>(null);
  const entries = orderTimeline(props.createdAt, props.events);
  const link = props.trackingUrl?.startsWith("https://") ? props.trackingUrl : null;

  return (
    <section aria-labelledby="tracking-title" className="rounded-3xl border border-white/10 bg-white/[0.02] p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <Truck size={17} className="text-[var(--gold)]" aria-hidden="true" />
        <h2 id="tracking-title" className="text-sm uppercase tracking-[0.16em] sm:text-base">
          Acompanhamento da entrega
        </h2>
      </div>

      <p className="mt-4 text-sm text-white/70">
        Situação da entrega:{" "}
        <strong className="font-semibold text-white">{deliveryStatusLabel(props.status)}</strong>
      </p>

      {props.carrier && <p className="mt-1 text-sm text-white/70">Transportadora: {props.carrier}</p>}

      {props.trackingCode ? (
        <div className="mt-4 rounded-2xl border border-white/10 p-4">
          <p className="text-[11px] uppercase tracking-[0.18em] text-white/65">Código de rastreamento</p>
          <p className="mt-1 break-all font-mono text-base text-[var(--gold)]">{props.trackingCode}</p>
          <button
            type="button"
            onClick={async () =>
              setCopied(
                (await copyText(props.trackingCode ?? ""))
                  ? "Código copiado."
                  : "Selecione o código e copie.",
              )
            }
            className="mt-3 min-h-11 rounded-full border border-white/20 px-5 text-xs uppercase tracking-widest hover:border-[var(--gold)]"
          >
            Copiar código
          </button>
          {copied && (
            <p role="status" className="mt-2 text-xs text-white/75">
              {copied}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-2 text-sm text-white/65">Ainda não há código de rastreamento.</p>
      )}

      {link && (
        <a
          href={link}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm text-[var(--gold)] underline underline-offset-4"
        >
          Rastrear na transportadora <ExternalLink size={14} aria-hidden="true" />
        </a>
      )}

      <h3 className="mt-6 text-[11px] uppercase tracking-[0.18em] text-white/65">Linha do tempo</h3>
      <ol className="mt-3 space-y-4 border-l border-white/15 pl-4">
        {entries.map((entry) => (
          <li key={entry.id} className="relative">
            <span aria-hidden="true" className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-[var(--gold)]" />
            <p className="text-sm text-white/90">{entry.title}</p>
            {entry.detail && <p className="break-all text-xs text-white/70">{entry.detail}</p>}
            <p className="text-xs text-white/60">{dateTime(entry.at)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
