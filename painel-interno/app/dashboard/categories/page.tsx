"use client";

import { useState } from "react";
import { ask, notify, notifyError } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import { LoadError, RowsSkeleton } from "@/components/ui/states";
import { apiFetch } from "@/lib/api";
import { useResource } from "@/lib/resource";
import CategoryForm from "./components/CategoryForm";
import CategoryTable from "./components/CategoryTable";
import { Category } from "./types/types";

type CategoryPayload = {
  name: string;
  slug: string;
};

export default function CategoriesPage() {
  const { data, error, refresh } = useResource<Category[]>("/categories");
  const [editing, setEditing] = useState<Category | null>(null);

  async function handleSave(payload: CategoryPayload): Promise<void> {
    if (editing) {
      await apiFetch(`/admin/categories/${editing.id}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
    } else {
      await apiFetch("/admin/categories", {
        method: "POST",
        body: JSON.stringify(payload),
      });
    }

    notify(editing ? "Categoria atualizada." : "Categoria criada.");
    setEditing(null);
    await refresh();
  }

  async function handleDelete(category: Category): Promise<void> {
    const confirmed = await ask({
      title: `Excluir a categoria ${category.name}?`,
      description: "A exclusão não pode ser desfeita.",
      confirmText: "Excluir",
    });

    if (!confirmed) {
      return;
    }

    try {
      await apiFetch(`/admin/categories/${category.id}`, {
        method: "DELETE",
      });
      notify("Categoria excluída.");
    } catch (failure) {
      notifyError(failure, "A categoria não foi excluída.");
      return;
    }

    if (editing?.id === category.id) {
      setEditing(null);
    }

    await refresh();
  }

  return (
    <section className="space-y-5">
      <PageHeader title="Categorias" />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <CategoryForm
          // Trocar de categoria recomeça o formulário com os dados dela.
          key={editing?.id ?? "nova"}
          editing={editing}
          onSave={handleSave}
          onCancel={() => setEditing(null)}
        />
        <div className="min-w-0 space-y-4">
          {error && (
            <LoadError message={error} stale={data !== undefined} onRetry={() => void refresh()} />
          )}
          {!data && !error && <RowsSkeleton rows={4} />}
          {data && (
            <CategoryTable
              categories={data}
              onEdit={(category) => {
                setEditing(category);
                window.scrollTo({ top: 0 });
              }}
              onDelete={(category) => void handleDelete(category)}
            />
          )}
        </div>
      </div>
    </section>
  );
}
