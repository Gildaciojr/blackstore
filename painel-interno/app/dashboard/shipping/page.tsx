"use client";

import { useCallback, useState } from "react";
import { Plus, Truck } from "lucide-react";
import { ask, notify, notifyError } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import { apiFetch } from "@/lib/api";
import { useResource } from "@/lib/resource";
import ShippingTable from "./components/ShippingTable";
import ShippingModal from "./components/ShippingModal";
import { ShippingRate } from "./types/types";

export default function ShippingPage() {
  const { data, error, refresh } = useResource<ShippingRate[]>("/admin/shipping");

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ShippingRate | null>(null);
  const close = useCallback(() => setOpen(false), []);

  async function handleDelete(rate: ShippingRate) {
    const sure = await ask({
      title: `Excluir o frete ${rate.name}?`,
      description: "Essa ação não pode ser desfeita.",
      confirmText: "Excluir",
    });
    if (!sure) return;

    try {
      await apiFetch(`/admin/shipping/${rate.id}`, {
        method: "DELETE",
      });
      notify("Frete excluído.");
    } catch (failure) {
      notifyError(failure, "O frete não foi excluído.");
    }

    await refresh();
  }

  return (
    <section className="space-y-5">
      <PageHeader
        title="Fretes"
        actions={
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
            className="btn btn-primary"
          >
            <Plus size={17} aria-hidden />
            Novo frete
          </button>
        }
      />

      {error && (
        <LoadError message={error} stale={data !== undefined} onRetry={() => void refresh()} />
      )}
      {!data && !error && <RowsSkeleton rows={4} />}
      {data && data.length === 0 && <EmptyState icon={Truck} title="Nenhum frete cadastrado" />}
      {data && data.length > 0 && (
        <ShippingTable
          data={data}
          onEdit={(item) => {
            setEditing(item);
            setOpen(true);
          }}
          onDelete={(item) => void handleDelete(item)}
        />
      )}

      {open && (
        <ShippingModal
          key={editing?.id ?? "novo"}
          onClose={close}
          onSuccess={refresh}
          initialData={editing}
        />
      )}
    </section>
  );
}
