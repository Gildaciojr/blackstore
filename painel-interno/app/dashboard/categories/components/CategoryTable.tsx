"use client";

import { FolderTree, Pencil, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/ui/states";
import { Category } from "../types/types";

type Props = {
  categories: Category[];
  onEdit: (category: Category) => void;
  onDelete: (category: Category) => void;
};

export default function CategoryTable({
  categories,
  onEdit,
  onDelete,
}: Props) {
  if (categories.length === 0) {
    return <EmptyState icon={FolderTree} title="Nenhuma categoria cadastrada" />;
  }

  return (
    <ul className="card divide-y divide-[var(--line)]">
      {categories.map((category) => (
        <li key={category.id} className="flex items-center gap-2 py-2 pl-4 pr-2 sm:pl-5">
          <div className="min-w-0 flex-1">
            <p className="break-words font-medium">{category.name}</p>
            <p className="break-all text-[13px] text-[var(--muted2)]">/{category.slug}</p>
          </div>
          <button
            type="button"
            onClick={() => onEdit(category)}
            aria-label={`Editar ${category.name}`}
            title="Editar"
            className="icon-btn"
          >
            <Pencil size={17} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onDelete(category)}
            aria-label={`Excluir ${category.name}`}
            title="Excluir"
            className="icon-btn hover:!text-red-300"
          >
            <Trash2 size={17} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
