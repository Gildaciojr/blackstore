"use client";

import { useState } from "react";
import { notify, notifyError } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import { LoadError, RowsSkeleton } from "@/components/ui/states";
import { apiFetch } from "@/lib/api";
import { useResource } from "@/lib/resource";

import CouponForm from "./components/CouponForm";
import CouponTable from "./components/CouponTable";
import { Coupon } from "./types/types";

export default function CouponsPage() {
  const { data, error, refresh } = useResource<Coupon[]>("/admin/coupons");
  const [editing, setEditing] = useState<Coupon | null>(null);

  async function handleSave(data: {
    code: string;
    discount: number;
    maxUses: number;
    expiresAt: string;
    isFeatured: boolean;
    active: boolean;
  }) {
    if (editing) {
      await apiFetch(`/admin/coupons/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify(data),
      });
    } else {
      await apiFetch("/admin/coupons", {
        method: "POST",
        body: JSON.stringify(data),
      });
    }

    notify(editing ? "Cupom atualizado." : "Cupom criado.");
    setEditing(null);
    await refresh();
  }

  async function handleDelete(id: string) {
    // A confirmação é pedida pela própria tabela.
    try {
      await apiFetch(`/admin/coupons/${id}`, {
        method: "DELETE",
      });
      notify("Cupom excluído.");
    } catch (failure) {
      notifyError(failure, "O cupom não foi excluído.");
      return;
    }

    if (editing?.id === id) {
      setEditing(null);
    }

    await refresh();
  }

  return (
    <section className="space-y-5">
      <PageHeader title="Cupons" />

      <CouponForm
        // Trocar de cupom recomeça o formulário com os dados dele.
        key={editing?.id ?? "novo"}
        editing={editing}
        onSave={handleSave}
        onCancel={() => setEditing(null)}
      />

      {error && (
        <LoadError message={error} stale={data !== undefined} onRetry={() => void refresh()} />
      )}
      {!data && !error && <RowsSkeleton rows={4} />}
      {data && (
        <CouponTable
          coupons={data}
          onEdit={(coupon) => {
            setEditing(coupon);
            window.scrollTo({ top: 0 });
          }}
          onDelete={(id) => void handleDelete(id)}
        />
      )}
    </section>
  );
}
