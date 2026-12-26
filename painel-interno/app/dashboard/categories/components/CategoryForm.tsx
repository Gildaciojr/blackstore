"use client";

import { FormEvent, useMemo, useState } from "react";
import { Category } from "../types/types";

type CategoryFormData = {
  name: string;
  slug: string;
};

type Props = {
  editing: Category | null;
  onSave: (data: CategoryFormData) => Promise<void>;
  onCancel: () => void;
};

type FormState = {
  name: string;
  slug: string;
};

function generateSlug(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/--+/g, "-");
}

export default function CategoryForm({
  editing,
  onSave,
  onCancel,
}: Props) {
  const isEditing = useMemo(() => Boolean(editing), [editing]);

  const [form, setForm] = useState<FormState>(() => ({
    name: editing?.name ?? "",
    slug: editing?.slug ?? "",
  }));
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  function handleNameChange(value: string): void {
    setForm((prev) => ({
      ...prev,
      name: value,
      slug: isEditing ? prev.slug : generateSlug(value),
    }));
  }

  function handleSlugChange(value: string): void {
    setForm((prev) => ({
      ...prev,
      slug: generateSlug(value),
    }));
  }

  function resetForm(): void {
    setForm({
      name: "",
      slug: "",
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();

    const trimmedName = form.name.trim();
    const trimmedSlug = form.slug.trim();

    if (!trimmedName) {
      setError("O nome da categoria é obrigatório.");
      return;
    }

    if (!trimmedSlug) {
      setError("O slug da categoria é obrigatório.");
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      await onSave({
        name: trimmedName,
        slug: generateSlug(trimmedSlug),
      });

      if (!isEditing) {
        resetForm();
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="card space-y-4 p-4 sm:p-5">
      <h2 className="section-title">{isEditing ? "Editar categoria" : "Nova categoria"}</h2>

      <label className="block">
        <span className="label">Nome da categoria</span>
        <input
          value={form.name}
          onChange={(e) => handleNameChange(e.target.value)}
          placeholder="Ex.: Moda Fitness"
          disabled={isSubmitting}
          className="input"
        />
      </label>

      <label className="block">
        <span className="label">Endereço na loja (slug)</span>
        <input
          value={form.slug}
          onChange={(e) => handleSlugChange(e.target.value)}
          placeholder="moda-fitness"
          autoCapitalize="none"
          spellCheck={false}
          disabled={isSubmitting}
          className="input"
        />
      </label>

      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={isSubmitting} className="btn btn-primary">
          {isSubmitting ? "Salvando..." : isEditing ? "Atualizar categoria" : "Criar categoria"}
        </button>
        {isEditing && (
          <button type="button" onClick={onCancel} disabled={isSubmitting} className="btn">
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
