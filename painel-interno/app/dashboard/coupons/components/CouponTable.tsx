"use client";

import { useMemo, useState } from "react";
import { Coupon } from "../types/types";
import { Pencil, Star, TicketPercent, Trash2 } from "lucide-react";
import ConfirmModal from "@/components/ui/ConfirmModal";
import { EmptyState } from "@/components/ui/states";

type Props = {
  coupons: Coupon[];
  onEdit: (coupon: Coupon) => void;
  onDelete: (id: string) => void;
};

type Filter = "all" | "active" | "inactive" | "expired" | "featured";

export default function CouponTable({
  coupons,
  onEdit,
  onDelete,
}: Props) {
  const [filter, setFilter] = useState<Filter>("all");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  function isExpired(date: string) {
    return new Date(date) < new Date();
  }

  // ===== FILTRO (SEM ALTERAR BACKEND) =====
  const filteredCoupons = useMemo(() => {
    return coupons.filter((coupon) => {
      const expired = isExpired(coupon.expiresAt);

      if (filter === "active") return coupon.active && !expired;
      if (filter === "inactive") return !coupon.active;
      if (filter === "expired") return expired;
      if (filter === "featured") return coupon.isFeatured;

      return true;
    });
  }, [coupons, filter]);

  function handleDeleteClick(id: string) {
    setDeletingId(id);
  }

  function confirmDelete() {
    if (deletingId) {
      onDelete(deletingId);
      setDeletingId(null);
    }
  }

  function cancelDelete() {
    setDeletingId(null);
  }

  const deleting = coupons.find((coupon) => coupon.id === deletingId);

  function situation(coupon: Coupon) {
    if (isExpired(coupon.expiresAt)) {
      return <span className="badge border-red-400/30 bg-red-400/10 text-red-300">Expirado</span>;
    }
    if (!coupon.active) return <span className="badge text-[var(--muted)]">Inativo</span>;
    return (
      <span className="badge border-emerald-400/30 bg-emerald-400/10 text-emerald-300">Ativo</span>
    );
  }

  const filters: { key: Filter; label: string }[] = [
    { key: "all", label: "Todos" },
    { key: "active", label: "Ativos" },
    { key: "inactive", label: "Inativos" },
    { key: "expired", label: "Expirados" },
    { key: "featured", label: "Destaque" },
  ];

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Situação" className="flex flex-wrap gap-1.5">
        {filters.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={filter === item.key}
            onClick={() => setFilter(item.key)}
            className="chip"
          >
            {item.label}
          </button>
        ))}
      </div>

      {filteredCoupons.length === 0 ? (
        <EmptyState icon={TicketPercent} title="Nenhum cupom por aqui" />
      ) : (
        <div className="card">
          <table className="data-table">
            <thead className="max-md:sr-only">
              <tr>
                <th>Código</th>
                <th>Desconto</th>
                <th>Uso</th>
                <th>Validade</th>
                <th>Situação</th>
                <th>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredCoupons.map((coupon) => (
                <tr
                  key={coupon.id}
                  className="max-md:grid max-md:grid-cols-[1fr_auto] max-md:items-center max-md:gap-x-3 max-md:border-b max-md:border-[var(--line)] max-md:p-3 max-md:last:border-0 max-md:[&>td]:border-0 max-md:[&>td]:p-1"
                >
                  <td className="font-medium">
                    <span className="flex items-center gap-2 break-all">
                      {coupon.code}
                      {coupon.isFeatured && (
                        <Star
                          size={14}
                          aria-label="Em destaque"
                          className="shrink-0 fill-[var(--gold)] text-[var(--gold)]"
                        />
                      )}
                    </span>
                  </td>
                  <td className="tabular-nums">{coupon.discount}%</td>
                  <td className="tabular-nums text-[var(--muted)]">
                    <span className="md:hidden">Usado </span>
                    {coupon.used}/{coupon.maxUses}
                  </td>
                  <td className="tabular-nums text-[var(--muted)] max-md:text-right">
                    {new Date(coupon.expiresAt).toLocaleDateString("pt-BR", { timeZone: "UTC" })}
                  </td>
                  <td>{situation(coupon)}</td>
                  <td>
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onEdit(coupon)}
                        aria-label={`Editar ${coupon.code}`}
                        title="Editar"
                        className="icon-btn"
                      >
                        <Pencil size={17} aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClick(coupon.id)}
                        aria-label={`Excluir ${coupon.code}`}
                        title="Excluir"
                        className="icon-btn hover:!text-red-300"
                      >
                        <Trash2 size={17} aria-hidden />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={!!deletingId}
        title={`Excluir ${deleting?.code ?? "cupom"}?`}
        description="Essa ação não pode ser desfeita."
        confirmText="Excluir"
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
      />
    </div>
  );
}
