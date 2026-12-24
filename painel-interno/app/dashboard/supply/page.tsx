"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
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
import { customerWhatsAppLink } from "@/lib/whatsapp";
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
  const [items, setItems] = useState<SupplyItem[] | null>(null);
  const [filters, setFilters] = useState<Filters>(EMPTY);
  /** Falha de leitura não é lista vazia. */
  const [failure, setFailure] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);

  const load = useCallback(async () => {
    try {
      setItems(await apiFetch<SupplyItem[]>("/admin/supply"));
      setFailure(null);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "Não foi possível carregar a lista.");
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  const unique = (values: string[]) =>
    [...new Set(values)].filter(Boolean).sort((a, b) => a.localeCompare(b, "pt-BR"));

  const all = useMemo(() => items ?? [], [items]);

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
        overdue: list.some((item) => item.overdue),
        list,
      }))
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, "pt-BR") ||
          SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size),
      );
  }, [all, filters]);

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
      await load();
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
    <label className="text-xs text-white/60">
      {label}
      <select
        className="input mt-1"
        value={filters[key]}
        onChange={(event) => setFilters({ ...filters, [key]: event.target.value })}
      >
        <option value="" className="text-black">
          Todos
        </option>
        {options.map(([value, text]) => (
          <option key={value} value={value} className="text-black">
            {text}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section className="mx-auto w-full max-w-6xl space-y-6 py-6">
      <div>
        <h1 className="text-3xl font-light">Mercadorias a encomendar</h1>
        <p className="mt-2 text-sm text-white/55">
          Somente pedidos pagos. Depois de receber, lance o estoque em Produtos e separe os
          pendentes.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
          SUPPLY_STATUS_OPTIONS.map((v) => [
            v,
            SUPPLY_STATUS_LABELS[v],
          ]),
        )}
        <label className="text-xs text-white/60">
          Pedidos desde
          <input
            type="date"
            className="input mt-1"
            value={filters.from}
            onChange={(event) => setFilters({ ...filters, from: event.target.value })}
          />
        </label>
        <label className="text-xs text-white/60">
          Pedidos até
          <input
            type="date"
            className="input mt-1"
            value={filters.to}
            onChange={(event) => setFilters({ ...filters, to: event.target.value })}
          />
        </label>
        <button
          type="button"
          onClick={() => setFilters(EMPTY)}
          className="self-end rounded-full border border-white/20 px-4 py-3 text-sm"
        >
          Limpar filtros
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm" aria-live="polite">
          <strong className="text-[var(--gold)]">{items === null ? "—" : pieces}</strong>{" "}
          {pieces === 1 ? "peça pendente" : "peças pendentes"}
        </p>
        <button
          type="button"
          onClick={() => void allocate()}
          disabled={busy || all.length === 0}
          className="rounded-full bg-[var(--gold)] px-5 py-3 text-sm font-medium text-black disabled:opacity-50"
        >
          {busy ? "Separando..." : "Separar pendentes com o estoque"}
        </button>
        <button
          type="button"
          onClick={exportCsv}
          disabled={groups.length === 0}
          className="rounded-full border border-white/20 px-5 py-3 text-sm disabled:opacity-50"
        >
          Exportar CSV
        </button>
        <button
          type="button"
          onClick={() => setPrinting(true)}
          disabled={groups.length === 0}
          className="rounded-full border border-white/20 px-5 py-3 text-sm disabled:opacity-50"
        >
          Imprimir lista
        </button>
      </div>

      {message && (
        <p role="status" className="text-sm text-[var(--gold)]">
          {message}
        </p>
      )}

      {failure && (
        <div role="alert" className="rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-sm">
          <p className="text-red-300">
            A lista não pôde ser carregada ({failure}). Isso não significa que não há peças
            pendentes.
            {items !== null && " O que aparece abaixo é a última leitura."}
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 rounded-full border border-white/25 px-4 py-2"
          >
            Tentar de novo
          </button>
        </div>
      )}
      {items === null && !failure && <p>Carregando...</p>}
      {items !== null && !failure && groups.length === 0 && (
        <p className="text-sm text-white/55">Nenhuma peça pendente com estes filtros.</p>
      )}

      <ul className="space-y-3">
        {groups.map((group) => (
          <li key={group.key} className="bs-glass rounded-2xl p-4">
            <button
              type="button"
              aria-expanded={open === group.key}
              onClick={() => setOpen(open === group.key ? null : group.key)}
              className="flex w-full items-center gap-3 text-left"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={
                  group.image.startsWith("/uploads")
                    ? `${process.env.NEXT_PUBLIC_API_URL}${group.image}`
                    : group.image
                }
                alt=""
                className="h-14 w-14 shrink-0 rounded-lg object-cover"
              />
              <span className="min-w-0 flex-1">
                <span className="block break-words">{group.name}</span>
                <span className="block text-xs text-white/55">
                  {group.category} · Tamanho {group.size || "único"}
                </span>
                {group.overdue && (
                  <span data-overdue className="block text-xs text-red-300">
                    Há pedido com preparação atrasada
                  </span>
                )}
              </span>
              <span className="shrink-0 rounded-full border border-red-400/30 bg-red-400/10 px-3 py-1 text-sm text-red-300">
                {group.total}
              </span>
            </button>

            {open === group.key && (
              <ul className="mt-4 space-y-4 border-t border-white/10 pt-4">
                {group.list.map((item) => {
                  const link = customerWhatsAppLink(item.order.customer, item.order.id);
                  return (
                    <li key={item.id} className="text-sm">
                      <p>
                        <Link
                          href={`/dashboard/orders?pedido=${item.order.id}`}
                          className="text-[var(--gold)] underline underline-offset-4"
                        >
                          Pedido #{item.order.id.slice(0, 8)}
                        </Link>{" "}
                        · {item.order.customer.name}{" "}
                        {item.order.customer.surname} · {CHANNEL_LABELS[item.channel]} ·{" "}
                        {new Date(item.order.createdAt).toLocaleDateString("pt-BR")}
                      </p>
                      <p className="text-white/60">
                        Pendentes {item.pending} de {item.quantity} ·{" "}
                        {SUPPLY_STATUS_LABELS[statusOf(item)]}
                        {item.dueAt &&
                          ` · ${item.overdue ? "atrasado desde" : "preparar até"} ${dueDate(item.dueAt)}`}
                      </p>
                      {item.supplyEvents && item.supplyEvents.length > 0 && (
                        <ul aria-label="Histórico" className="mt-1 space-y-0.5 text-xs text-white/50">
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
                      <p className="mt-1">
                        {item.order.customer.phone || "Sem telefone"}{" "}
                        {link && (
                          <a
                            href={link}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-2 text-[var(--gold)] underline underline-offset-4"
                          >
                            Chamar no WhatsApp
                          </a>
                        )}
                      </p>
                      <SupplyStatusForm itemId={item.id} status={statusOf(item)} onSaved={load} />
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ul>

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
