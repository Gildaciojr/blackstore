"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ClipboardList, Download } from "lucide-react";

import PageHeader from "@/components/ui/PageHeader";
import Pagination from "@/components/ui/Pagination";
import SearchInput from "@/components/ui/SearchInput";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import { useResource } from "@/lib/resource";
import OrderTable from "./components/OrderTable";
import OrderDetails from "./components/OrderDetails";
import PaymentReviews from "./components/PaymentReviews";
import { Order } from "./types/types";
import { csvText, describeOrderItem } from "./items";
import { waitingSupply } from "../metrics";
import {
  ALLOCATION_STYLES,
  allocationOf,
  CHANNEL_LABELS,
  type OrderChannel,
} from "@/lib/commerce";

type StatusFilter =
  | "all"
  | "pending"
  | "processing"
  | "paid"
  | "shipped"
  | "delivered"
  | "canceled";

/** Recortes que não são um status do pedido. */
type Queue = "all" | "today" | "supply" | "overdue";

const PAGE_SIZE = 20;

const STATUS_OPTIONS: [StatusFilter, string][] = [
  ["all", "Todos"],
  ["pending", "Aguardando pagamento"],
  ["paid", "Pagos"],
  ["processing", "Em preparação"],
  ["shipped", "Enviados"],
  ["delivered", "Entregues"],
  ["canceled", "Cancelados"],
];

const QUEUES: [Queue, string][] = [
  ["all", "Tudo"],
  ["today", "Hoje"],
  ["supply", "Aguardando fornecimento"],
  ["overdue", "Atrasados"],
];

const QUEUE_PARAM: Record<Queue, string> = {
  all: "",
  today: "hoje",
  supply: "fornecimento",
  overdue: "atrasados",
};

const CHANNELS: (OrderChannel | "all")[] = ["all", "RETAIL", "WHOLESALE", "MIXED"];

const sameStatus = (order: Order, status: StatusFilter) =>
  order.status === status || (status === "canceled" && order.status === "cancelled");

function formatCurrency(value: number): string {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function isToday(dateString: string): boolean {
  const date = new Date(dateString);
  const today = new Date();

  return (
    date.getDate() === today.getDate() &&
    date.getMonth() === today.getMonth() &&
    date.getFullYear() === today.getFullYear()
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<RowsSkeleton rows={6} height={84} />}>
      <OrdersCenter />
    </Suspense>
  );
}

function OrdersCenter() {
  const params = useSearchParams();
  const { data, error, refresh } = useResource<Order[]>("/admin/orders");
  const orders = useMemo(() => data ?? [], [data]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    () => STATUS_OPTIONS.find(([value]) => value === params.get("status"))?.[0] ?? "all",
  );
  const [queue, setQueue] = useState<Queue>(
    () => QUEUES.find(([value]) => value !== "all" && QUEUE_PARAM[value] === params.get("fila"))?.[0] ?? "all",
  );
  const [channelFilter, setChannelFilter] = useState<OrderChannel | "all">(
    () => CHANNELS.find((value) => value === params.get("canal")) ?? "all",
  );
  const [page, setPage] = useState(1);
  /** Tudo aparece junto: a revisão de pagamentos não empurra a lista já lida. */
  const [reviewsReady, setReviewsReady] = useState(false);
  const onReviewsReady = useCallback(() => setReviewsReady(true), []);
  const ready = reviewsReady && (data !== undefined || error !== null);

  /** Atalho vindo do início ou do fornecimento: abre o pedido indicado no endereço. */
  const [wanted, setWanted] = useState(() => params.get("pedido"));
  if (wanted && data) {
    if (data.some((order) => order.id === wanted)) setSelectedId(wanted);
    setWanted(null);
  }

  // Os filtros ficam no endereço para recarregar e voltar; a busca não, porque traz nomes.
  useEffect(() => {
    if (wanted) return;
    const next = new URLSearchParams();
    if (statusFilter !== "all") next.set("status", statusFilter);
    if (queue !== "all") next.set("fila", QUEUE_PARAM[queue]);
    if (channelFilter !== "all") next.set("canal", channelFilter);
    const text = next.toString();
    if (window.location.search !== (text ? `?${text}` : "")) {
      window.history.replaceState(null, "", `${window.location.pathname}${text ? `?${text}` : ""}`);
    }
  }, [statusFilter, queue, channelFilter, wanted]);

  const today = useMemo(() => {
    const list = orders.filter((order) => isToday(order.createdAt));
    return { count: list.length, total: list.reduce((acc, order) => acc + order.total, 0) };
  }, [orders]);

  /** Contagens consideram o canal escolhido. */
  const inChannel = useMemo(
    () =>
      channelFilter === "all"
        ? orders
        : orders.filter((order) => (order.channel ?? "RETAIL") === channelFilter),
    [orders, channelFilter],
  );

  const inQueue = useMemo(
    () =>
      inChannel.filter(
        (order) =>
          queue === "all" ||
          (queue === "today" && isToday(order.createdAt)) ||
          (queue === "supply" && waitingSupply(order)) ||
          (queue === "overdue" && order.overdue),
      ),
    [inChannel, queue],
  );

  const filteredOrders = useMemo(() => {
    const byStatus =
      statusFilter === "all"
        ? inQueue
        : inQueue.filter((order) => sameStatus(order, statusFilter));
    const normalizedSearch = search.trim().replace(/^#/, "").toLowerCase();
    if (!normalizedSearch) return byStatus;

    return byStatus.filter((order) => {
      const fullName =
        `${order.customer.name} ${order.customer.surname}`.toLowerCase();

      return (
        fullName.includes(normalizedSearch) ||
        order.customer.email.toLowerCase().includes(normalizedSearch) ||
        order.id.toLowerCase().includes(normalizedSearch)
      );
    });
  }, [inQueue, search, statusFilter]);

  /** Trocar o recorte volta para a primeira página. */
  const [view, setView] = useState("");
  const currentView = `${search}|${queue}|${statusFilter}|${channelFilter}`;
  if (view !== currentView) {
    setView(currentView);
    setPage(1);
  }

  const closeDetails = useCallback(() => setSelectedId(null), []);

  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));

  const paginatedOrders = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return filteredOrders.slice(start, start + PAGE_SIZE);
  }, [filteredOrders, page]);

  function exportOrdersCsv(): void {
    const headers = [
      "pedido",
      "cliente",
      "email",
      "status",
      "total",
      "data",
      "itens",
      "canal",
      "separacao",
    ];

    const rows = filteredOrders.map((order) => [
      csvText(order.id),
      csvText(`${order.customer.name} ${order.customer.surname}`),
      csvText(order.customer.email),
      csvText(order.status),
      order.total.toFixed(2),
      new Date(order.createdAt).toLocaleDateString("pt-BR"),
      csvText(order.items.map(describeOrderItem).join(" | ")),
      CHANNEL_LABELS[order.channel ?? "RETAIL"],
      ALLOCATION_STYLES[allocationOf(order.items)].label,
    ]);

    const csv = [headers, ...rows]
      .map((row) =>
        row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")
      )
      .join("\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.setAttribute("download", "pedidos-blackstore.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-5">
      <PageHeader
        title="Pedidos"
        description={
          data
            ? `Hoje: ${today.count} ${today.count === 1 ? "pedido" : "pedidos"}, ${formatCurrency(today.total)} em compras.`
            : "Lendo os pedidos."
        }
        actions={
          <button type="button" onClick={exportOrdersCsv} disabled={!data} className="btn">
            <Download size={16} aria-hidden />
            Exportar CSV
          </button>
        }
      />

      {!ready && <RowsSkeleton rows={6} height={84} />}
      <div hidden={!ready} className="space-y-5">
        <PaymentReviews onChanged={() => void refresh()} onReady={onReviewsReady} />

        <div className="space-y-3">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Cliente, e-mail ou número"
              className="lg:max-w-md"
            />
            <div role="group" aria-label="Fila" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:ml-auto">
              {QUEUES.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="chip"
                  aria-pressed={queue === value}
                  onClick={() => setQueue(value)}
                >
                  {label}
                  {value === "overdue" && (
                    <span className="tabular-nums">
                      {inChannel.filter((order) => order.overdue).length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-2 xl:flex-row xl:items-center xl:justify-between">
            <div role="group" aria-label="Situação" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0">
              {STATUS_OPTIONS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="chip"
                  aria-pressed={statusFilter === value}
                  onClick={() => setStatusFilter(value)}
                >
                  {label}
                  <span className="tabular-nums opacity-70">
                    {value === "all"
                      ? inQueue.length
                      : inQueue.filter((order) => sameStatus(order, value)).length}
                  </span>
                </button>
              ))}
            </div>
            <select
              aria-label="Canal de venda"
              className="input sm:!w-auto"
              value={channelFilter}
              onChange={(event) =>
                setChannelFilter(CHANNELS.find((value) => value === event.target.value) ?? "all")
              }
            >
              {CHANNELS.map((value) => (
                <option key={value} value={value}>
                  {value === "all" ? "Todos os canais" : CHANNEL_LABELS[value]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && <LoadError message={error} stale={data !== undefined} onRetry={() => void refresh()} />}
        {data && filteredOrders.length === 0 && (
          <EmptyState icon={ClipboardList} title="Nenhum pedido encontrado">
            Mude a busca ou os filtros.
          </EmptyState>
        )}
        {paginatedOrders.length > 0 && (
          <OrderTable orders={paginatedOrders} onSelect={(order) => setSelectedId(order.id)} />
        )}
        <Pagination
          page={page}
          totalPages={totalPages}
          setPage={(next) => {
            setPage(next);
            window.scrollTo({ top: 0 });
          }}
        />

      </div>

      <OrderDetails
        // A janela aberta acompanha a lista depois de separar ou registrar.
        order={orders.find((order) => order.id === selectedId) ?? null}
        onClose={closeDetails}
        onUpdated={refresh}
      />
    </section>
  );
}
