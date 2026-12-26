"use client";

import { useCallback, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { notifyError } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import Pagination from "@/components/ui/Pagination";
import SearchInput from "@/components/ui/SearchInput";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import { apiFetch } from "@/lib/api";
import { useResource } from "@/lib/resource";

import CustomerTable from "./components/CustomerTable";
import CustomerDetails from "./components/CustomerDetails";

import { Customer } from "./types/types";

const PAGE_SIZE = 30;

export default function CustomersPage() {
  const { data, error, refresh } = useResource<Customer[]>("/admin/customers");
  const [selected, setSelected] = useState<Customer | null>(null);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  /** A lista não traz endereços: o detalhe é consultado ao abrir o cliente. */
  async function openCustomer(customer: Customer) {
    try {
      setSelected(await apiFetch<Customer>(`/admin/customers/${customer.id}`));
    } catch (failure) {
      notifyError(failure, "Não foi possível abrir o cliente.");
    }
  }

  const closeCustomer = useCallback(() => setSelected(null), []);

  const visible = useMemo(() => {
    const customers = data ?? [];
    const term = search.trim().toLowerCase();
    return term
      ? customers.filter((customer) =>
          `${customer.name} ${customer.surname} ${customer.email}`.toLowerCase().includes(term),
        )
      : customers;
  }, [data, search]);
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);

  return (
    <section className="space-y-5">
      <PageHeader title="Clientes" />

      <SearchInput
        value={search}
        onChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
        placeholder="Buscar por nome ou e-mail"
        className="max-w-md"
      />

      {error && (
        <LoadError message={error} stale={data !== undefined} onRetry={() => void refresh()} />
      )}
      {!data && !error && <RowsSkeleton rows={6} />}
      {data && visible.length === 0 && <EmptyState icon={Users} title="Nenhum cliente encontrado" />}
      {visible.length > 0 && (
        <CustomerTable
          customers={visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE)}
          onSelect={(c) => void openCustomer(c)}
        />
      )}
      <Pagination
        page={current}
        totalPages={pages}
        setPage={(next) => {
          setPage(next);
          window.scrollTo({ top: 0 });
        }}
      />

      <CustomerDetails customer={selected} onClose={closeCustomer} />
    </section>
  );
}
