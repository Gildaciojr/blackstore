"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

import CustomerTable from "./components/CustomerTable";
import CustomerDetails from "./components/CustomerDetails";

import { Customer } from "./types/types";

export default function CustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selected, setSelected] = useState<Customer | null>(null);

  async function loadCustomers() {
    const data = await apiFetch<Customer[]>("/admin/customers");

    setCustomers(data);
  }

/** A lista não traz endereços: o detalhe é consultado ao abrir o cliente. */
  async function openCustomer(customer: Customer) {
    setSelected(await apiFetch<Customer>(`/admin/customers/${customer.id}`));
  }

const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const visible = term
    ? customers.filter((customer) =>
        `${customer.name} ${customer.surname} ${customer.email}`.toLowerCase().includes(term),
      )
    : customers;

useEffect(() => {

  queueMicrotask(() => {
    loadCustomers();
  });

}, []);

  return (
    <section>
      <h1 className="text-3xl mb-10">Clientes</h1>

      <label className="mb-4 block max-w-md text-sm text-white/70">
        Buscar por nome ou e-mail
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="mt-1 w-full rounded-lg border border-white/20 bg-black px-3 py-2 text-base text-white outline-none focus:border-[var(--gold)]"
        />
      </label>

      <div className="overflow-x-auto">
        <CustomerTable customers={visible} onSelect={(c) => void openCustomer(c)} />
      </div>

      <CustomerDetails customer={selected} onClose={() => setSelected(null)} />
    </section>
  );
}
