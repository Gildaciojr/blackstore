import {
  ALLOCATION_STYLES,
  allocationOf,
  CHANNEL_LABELS,
  type OrderChannel,
} from "@/lib/commerce";
import { orderStatusLabel } from "@/app/dashboard/orders/status";

const STATUS: Record<string, string> = {
  pending: "border-yellow-400/25 bg-yellow-400/10 text-yellow-300",
  paid: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  processing: "border-sky-400/25 bg-sky-400/10 text-sky-300",
  shipped: "border-violet-400/25 bg-violet-400/10 text-violet-300",
  delivered: "text-[var(--muted)]",
  canceled: "border-red-400/25 bg-red-400/10 text-red-300",
  cancelled: "border-red-400/25 bg-red-400/10 text-red-300",
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${STATUS[status] ?? ""}`}>{orderStatusLabel(status)}</span>;
}

/** Atacado e misto se destacam; varejo é o comum. */
export function ChannelBadge({ channel }: { channel?: OrderChannel }) {
  const value = channel ?? "RETAIL";
  return (
    <span
      className={`badge ${value === "RETAIL" ? "text-[var(--muted)]" : "border-[var(--gold)]/40 bg-[var(--gold-soft)] text-[var(--gold-2)]"}`}
    >
      {CHANNEL_LABELS[value]}
    </span>
  );
}

export function AllocationBadge({
  items,
}: {
  items: { quantity: number; allocatedQuantity?: number | null }[];
}) {
  const style = ALLOCATION_STYLES[allocationOf(items)];
  return <span className={`badge ${style.classes}`}>{style.label}</span>;
}

export const isCanceled = (status: string) => status === "canceled" || status === "cancelled";
