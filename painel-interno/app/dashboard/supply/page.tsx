"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Download,
  Loader2,
  MessageCircle,
  PackageCheck,
  Printer,
  SlidersHorizontal,
} from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import Thumb from "@/components/ui/Thumb";
import PrintView from "@/components/ui/PrintView";
import { apiFetch } from "@/lib/api";
import {
  CHANNEL_LABELS,
  dueDate,
  SUPPLY_STATUS_LABELS,
  SUPPLY_STATUS_OPTIONS,
  type OrderChannel,
  type SalesChannel,
  type SupplyEvent,
} from "@/lib/commerce";
import { useResource } from "@/lib/resource";
import { customerWhatsAppLink } from "@/lib/whatsapp";
import { freeStock } from "../products/catalog";
import type { Product } from "../products/types/types";
import { csvText } from "../orders/items";
import SupplyStatusForm from "../orders/components/SupplyStatusForm";

type SupplyItem = {
  id: string;
  productId: string;
  variantId?: string | null;
  size?: string | null;
  quantity: number;
  pending: number;
  channel: SalesChannel;
  supplyStatus?: string | null;
  supplyEvents?: SupplyEvent[];
  dueAt?: string | null;
  overdue?: boolean;
  product: { id: string; name: string; image: string; category?: { name: string } | null };
  order: {
    id: string;
    createdAt: string;
    channel: OrderChannel;
    customer: { id: string; name: string; surname: string; phone?: string | null };
  };
};

type Filters = {
  product: string;
  category: string;
  size: string;
  channel: string;
  status: string;
  from: string;
  to: string;
};

const EMPTY: Filters = {
  product: "",
  category: "",
  size: "",
  channel: "",
  status: "",
  from: "",
  to: "",
};

const SIZE_ORDER = ["PP", "P", "M", "G", "GG"];

/** Situação sem registro vale como aguardando fornecedor. */
const statusOf = (item: SupplyItem) => item.supplyStatus ?? "AWAITING_SUPPLIER";

function localDay(value: string) {
  const date = new Date(value);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export default function SupplyPage() {
  const supply = useResource<SupplyItem[]>("/admin/supply");
  const products = useResource<Product[]>("/admin/products");
  const items = supply.data ?? null;
  /** Falha de leitura não é lista vazia. */
  const failure = supply.error;
  const load = supply.refresh;
  const [filters, setFilters] = useState<Filters>(EMPTY);
  const [showFilters, setShowFilters] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  const unique = (values: string[]) =>
    [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));

  const all = useMemo(() => supply.data ?? [], [supply.data]);

  const groups = useMemo(() => {
    const filtered = all.filter(
      (item) =>
        (!filters.product || item.product.name === filters.product) &&
        (!filters.category || item.product.category?.name === filters.category) &&
        (!filters.size || item.size === filters.size) &&
        (!filters.channel || item.channel === filters.channel) &&
        (!filters.status || statusOf(item) === filters.status) &&
        (!filters.from || localDay(item.order.createdAt) >= filters.from) &&
        (!filters.to || localDay(item.order.createdAt) <= filters.to),
    );
    const map = new Map<string, SupplyItem[]>();
    for (const item of filtered) {
      const key = `${item.product.id}|${item.size ?? ""}`;
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return [...map.entries()]
      .map(([key, list]) => ({
        key,
        name: list[0].product.name,
        image: list[0].product.image,
        category: list[0].product.category?.name ?? "",
        size: list[0].size ?? "",
        total: list.reduce((sum, item) => sum + item.pending, 0),
        wholesale: list
          .filter((item) => item.channel === "WHOLESALE")
          .reduce((sum, item) => sum + item.pending, 0),
        orders: new Set(list.map((item) => item.order.id)).size,
        overdue: list.some((item) => item.overdue),
        list,
      }))
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, "pt-BR") ||
          SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size),
      );
  }, [all, filters]);

  /** Unidades físicas sem reserva: dá para separar agora, sem comprar. */
  const freeOf = useMemo(() => {
    const free = new Map<string, number>();
    for (const product of products.data ?? []) {
      if ((product.variants ?? []).length === 0) free.set(`${product.id}|`, freeStock(product));
      for (const variant of product.variants ?? []) {
        free.set(`${product.id}|${variant.size}`, freeStock(variant));
      }
    }
    return free;
  }, [products.data]);

  const active = Object.values(filters).filter(Boolean).length;
  const pieces = groups.reduce((sum, group) => sum + group.total, 0);

  async function allocate() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const result = await apiFetch<{ allocated: number }>("/admin/supply/allocate", {
        method: "POST",
        body: JSON.stringify({}),
      });
      setMessage(
        result.allocated > 0
          ? `${result.allocated} ${result.allocated === 1 ? "peça separada" : "peças separadas"} para os pedidos mais antigos.`
          : "Não há estoque livre para separar. Lance o estoque recebido em Produtos.",
      );
      await Promise.all([load(), products.refresh()]);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível separar.");
    } finally {
      setBusy(false);
    }
  }

  /** Lista para o fornecedor: sem cliente, pedido ou telefone. */
  function exportCsv() {
    const rows = [
      ["produto", "categoria", "tamanho", "quantidade"],
      ...groups.map((group) => [
        csvText(group.name),
        csvText(group.category),
        group.size || "Único",
        String(group.total),
      ]),
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "compras-fornecedor-blackstore.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const select = (label: string, key: keyof Filters, options: [string, string][]) => (
    <label className="text-[13px] text-[var(--muted)]">
      {label}
      <select
        className="input mt-1"
        value={filters[key]}
        onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}
      >
        <option value="">Todos</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className="space-y-5">
      <PageHeader
        title="Fornecimento"
        description="Peças de pedidos pagos que ainda precisam ser compradas ou separadas."
        actions={
          <>
            <button
              type="button"
              onClick={exportCsv}
              disabled={groups.length === 0}
              className="btn"
            >
              <Download size={16} aria-hidden />
              Exportar CSV
            </button>
            <button
              type="button"
              onClick={() => setPrinting(true)}
              disabled={groups.length === 0}
              className="btn"
            >
              <Printer size={16} aria-hidden />
              Imprimir lista
            </button>
          </>
        }
      />

      <div className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
        <p className="mr-auto" aria-live="polite">
          <strong className="text-2xl font-semibold tabular-nums">
            {items === null ? "—" : pieces}
          </strong>{" "}
          <span className="text-sm text-[var(--muted)]">
            {pieces === 1 ? "peça pendente" : "peças pendentes"}
          </span>
        </p>
        <button
          type="button"
          onClick={() => void allocate()}
          disabled={busy || all.length === 0}
          className="btn btn-primary"
        >
          {busy ? (
            <Loader2 size={16} aria-hidden className="animate-spin" />
          ) : (
            <PackageCheck size={17} aria-hidden />
          )}
          {busy ? "Separando..." : "Separar pendentes com o estoque"}
        </button>
      </div>

      {message && (
        <p role="status" className="text-sm text-[var(--gold-2)]">
          {message}
        </p>
      )}

      <div>
        <button
          type="button"
          aria-expanded={showFilters}
          onClick={() => setShowFilters((value) => !value)}
          className="btn"
        >
          <SlidersHorizontal size={16} aria-hidden />
          Filtros
          {active > 0 && (
            <span className="rounded bg-[var(--gold)] px-1.5 text-xs font-semibold text-black">
              {active}
            </span>
          )}
        </button>
        {showFilters && (
          <div className="card bs-in mt-3 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
            {select("Produto", "product", unique(all.map((i) => i.product.name)).map((v) => [v, v]))}
            {select(
              "Categoria",
              "category",
              unique(all.map((i) => i.product.category?.name ?? "")).map((v) => [v, v]),
            )}
            {select("Tamanho", "size", SIZE_ORDER.map((v) => [v, v]))}
            {select("Canal", "channel", [
              ["RETAIL", CHANNEL_LABELS.RETAIL],
              ["WHOLESALE", CHANNEL_LABELS.WHOLESALE],
            ])}
            {select(
              "Situação",
              "status",
              SUPPLY_STATUS_OPTIONS.map((v) => [v, SUPPLY_STATUS_LABELS[v]]),
            )}
            <label className="text-[13px] text-[var(--muted)]">
              Pedidos desde
              <input
                type="date"
                className="input mt-1"
                value={filters.from}
                onChange={(event) => setFilters({ ...filters, from: event.target.value })}
              />
            </label>
            <label className="text-[13px] text-[var(--muted)]">
              Pedidos até
              <input
                type="date"
                className="input mt-1"
                value={filters.to}
                onChange={(event) => setFilters({ ...filters, to: event.target.value })}
              />
            </label>
            <button type="button" onClick={() => setFilters(EMPTY)} className="btn self-end">
              Limpar filtros
            </button>
          </div>
        )}
      </div>

      {failure && (
        <LoadError message={failure} stale={items !== null} onRetry={() => void load()} />
      )}
      {items === null && !failure && <RowsSkeleton rows={5} height={76} />}
      {items !== null && !failure && groups.length === 0 && (
        <EmptyState icon={PackageCheck} title="Nenhuma peça pendente">
          {active > 0 ? "Nenhum resultado com estes filtros." : "Todos os pedidos pagos estão separados."}
        </EmptyState>
      )}

      {groups.length > 0 && (
        <ul className="card divide-y divide-[var(--line)] overflow-hidden">
          {groups.map((group) => {
            const free = freeOf.get(group.key);
            return (
              <li key={group.key}>
                <button
                  type="button"
                  aria-expanded={open === group.key}
                  onClick={() => setOpen(open === group.key ? null : group.key)}
                  className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-white/[.03] sm:gap-4 sm:px-5"
                >
                  <Thumb src={group.image} size={96} className="h-16 w-14" />
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[15px] font-medium">{group.name}</span>
                    <span className="mt-0.5 block text-[13px] text-[var(--muted2)]">
                      Tamanho {group.size || "único"}
                      {group.category && ` · ${group.category}`} · {group.orders}{" "}
                      {group.orders === 1 ? "pedido" : "pedidos"}
                    </span>
                    <span className="mt-1.5 flex flex-wrap gap-1.5">
                      {group.wholesale > 0 && (
                        <span className="badge border-[var(--gold)]/40 bg-[var(--gold-soft)] text-[var(--gold-2)]">
                          {group.wholesale} no atacado
                        </span>
                      )}
                      {free !== undefined && free > 0 && (
                        <span className="badge border-emerald-400/30 bg-emerald-400/10 text-emerald-300">
                          {free} {free === 1 ? "livre" : "livres"} no estoque
                        </span>
                      )}
                      {group.overdue && (
                        <span
                          data-overdue
                          className="badge border-red-400/60 bg-red-400/15 text-red-300"
                        >
                          Há pedido atrasado
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xl font-semibold tabular-nums text-amber-300">
                      {group.total}
                    </span>
                    <span className="block text-xs text-[var(--muted2)]">
                      {group.total === 1 ? "pendente" : "pendentes"}
                    </span>
                  </span>
                  <ChevronDown
                    size={18}
                    aria-hidden
                    className={`shrink-0 text-white/50 transition-transform ${open === group.key ? "rotate-180" : ""}`}
                  />
                </button>

                {open === group.key && (
                  <ul className="divide-y divide-[var(--line)] border-t border-[var(--line)] bg-[var(--bg-2)] px-4 sm:px-5">
                    {group.list.map((item) => {
                      const link = customerWhatsAppLink(item.order.customer, item.order.id);
                      return (
                        <li key={item.id} className="py-4 text-sm">
                          <div className="flex items-start gap-3">
                            <div className="min-w-0 flex-1">
                              <p className="break-words">
                                <Link
                                  href={`/dashboard/orders?pedido=${item.order.id}`}
                                  className="font-medium text-[var(--gold)] underline underline-offset-4"
                                >
                                  Pedido #{item.order.id.slice(0, 8)}
                                </Link>{" "}
                                · {item.order.customer.name} {item.order.customer.surname} ·{" "}
                                {CHANNEL_LABELS[item.channel]} ·{" "}
                                {new Date(item.order.createdAt).toLocaleDateString("pt-BR")}
                              </p>
                              <p className="mt-1 text-[var(--muted)]">
                                Pendentes {item.pending} de {item.quantity} ·{" "}
                                {SUPPLY_STATUS_LABELS[statusOf(item)]}
                                {item.dueAt &&
                                  ` · ${item.overdue ? "atrasado desde" : "preparar até"} ${dueDate(item.dueAt)}`}
                              </p>
                              {!link && (
                                <p className="mt-1 text-[var(--muted2)]">
                                  {item.order.customer.phone || "Sem telefone"}
                                </p>
                              )}
                            </div>
                            {link && (
                              <a
                                href={link}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Chamar ${item.order.customer.name} no WhatsApp`}
                                title={item.order.customer.phone ?? undefined}
                                className="btn"
                              >
                                <MessageCircle size={16} aria-hidden />
                                WhatsApp
                              </a>
                            )}
                          </div>
                          {item.supplyEvents && item.supplyEvents.length > 0 && (
                            <ul
                              aria-label="Histórico"
                              className="mt-2 space-y-0.5 text-[13px] text-[var(--muted2)]"
                            >
                              {item.supplyEvents.map((event) => (
                                <li key={event.id}>
                                  {new Date(event.createdAt).toLocaleString("pt-BR")} ·{" "}
                                  {SUPPLY_STATUS_LABELS[event.status] ?? event.status}
                                  {event.quantity ? ` (${event.quantity})` : ""}
                                  {event.note ? ` · ${event.note}` : ""}
                                </li>
                              ))}
                            </ul>
                          )}
                          <SupplyStatusForm
                            itemId={item.id}
                            status={statusOf(item)}
                            onSaved={load}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {printing && (
        <PrintView title="Lista de compras · BLACKSTORE" onClose={() => setPrinting(false)}>
          <p className="mb-4 text-sm">
            {new Date().toLocaleDateString("pt-BR")} · {pieces} peças
          </p>
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-black">
                <th className="py-2 pr-3">Produto</th>
                <th className="py-2 pr-3">Tamanho</th>
                <th className="py-2 text-right">Quantidade</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((group) => (
                <tr key={group.key} className="border-b border-black/20">
                  <td className="py-2 pr-3">{group.name}</td>
                  <td className="py-2 pr-3">{group.size || "Único"}</td>
                  <td className="py-2 text-right">{group.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </PrintView>
      )}
    </section>
  );
}
