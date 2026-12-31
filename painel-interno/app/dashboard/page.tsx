"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { LoadError, RowsSkeleton } from "@/components/ui/states";
import { useResource } from "@/lib/resource";
import DashboardCards from "./components/DashboardCards";
import RecentOrdersPanel from "./components/RecentOrdersPanel";
import RevenueChart from "./components/RevenueChart";
import StockOverviewPanel, { type PendingItem } from "./components/StockOverviewPanel";
import VisitsPanel from "./components/VisitsPanel";
import { queueOf, salesOf } from "./metrics";
import type { Order } from "./orders/types/types";
import type { Product } from "./products/types/types";
import type { DashboardStats } from "./types/types";

export default function DashboardPage() {
  const orders = useResource<Order[]>("/admin/orders");
  const products = useResource<Product[]>("/admin/products");
  const supply = useResource<PendingItem[]>("/admin/supply");
  const stats = useResource<DashboardStats>("/admin/dashboard");
  const [period, setPeriod] = useState(30);

  const sales = useMemo(() => salesOf(orders.data ?? [], period), [orders.data, period]);
  const queue = useMemo(() => queueOf(orders.data ?? []), [orders.data]);
  const active = (products.data ?? []).filter((product) => product.active !== false).length;
  const failure = orders.error ?? products.error;

  const totals: [string, number | undefined, string][] = [
    ["Produtos ativos", products.data && active, "/dashboard/products?situacao=ativo"],
    ["Categorias", stats.data?.categories, "/dashboard/categories"],
    ["Clientes", stats.data?.customers, "/dashboard/customers"],
    ["Cupons", stats.data?.coupons, "/dashboard/coupons"],
  ];

  return (
    <section className="space-y-5">
      <PageHeader
        title="Visão geral"
        actions={
          <>
            <Link href="/dashboard/orders" className="btn">
              <ClipboardList size={17} aria-hidden />
              Pedidos
            </Link>
            <Link href="/dashboard/products/new" className="btn btn-primary">
              <Plus size={17} aria-hidden />
              Novo produto
            </Link>
          </>
        }
      />

      {failure && (
        <LoadError
          message={failure}
          stale={orders.data !== undefined && products.data !== undefined}
          onRetry={() => {
            void orders.refresh();
            void products.refresh();
          }}
        />
      )}

      {!orders.data && !orders.error && <RowsSkeleton rows={3} height={150} />}

      {orders.data && (
        <>
          <DashboardCards queue={queue} />
          <RevenueChart sales={sales} period={period} onPeriod={setPeriod} />
        </>
      )}

      <VisitsPanel />

      {orders.data && (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <RecentOrdersPanel orders={orders.data.slice(0, 6)} />
          {products.data ? (
            <StockOverviewPanel products={products.data} pending={supply.data} />
          ) : (
            <div className="skeleton h-80" />
          )}
        </div>
      )}

      {(orders.data || orders.error) && (
        <nav aria-label="Totais da loja" className="card grid grid-cols-2 sm:grid-cols-4">
          {totals.map(([label, value, href]) => (
            <Link
              key={label}
              href={href}
              className="flex items-baseline justify-between gap-2 px-4 py-3.5 text-sm transition-colors hover:bg-white/[.03] sm:px-5"
            >
              <span className="text-[var(--muted)]">{label}</span>
              <span className="font-semibold tabular-nums">{value ?? "—"}</span>
            </Link>
          ))}
        </nav>
      )}
    </section>
  );
}
