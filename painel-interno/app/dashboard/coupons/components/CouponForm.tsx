"use client";

import { useState } from "react";
import Switch from "@/components/ui/Switch";
import { Coupon } from "../types/types";

type Props = {
  editing: Coupon | null;
  onSave: (data: {
    code: string;
    discount: number;
    maxUses: number;
    expiresAt: string;
    isFeatured: boolean;
    active: boolean;
  }) => Promise<void>;
  onCancel: () => void;
};

type FormState = {
  code: string;
  discount: number;
  maxUses: number;
  expiresAt: string;
  isFeatured: boolean;
  active: boolean;
};

export default function CouponForm({ editing, onSave, onCancel }: Props) {
  const [form, setForm] = useState<FormState>(() => ({
    code: editing?.code ?? "",
    discount: editing?.discount ?? 0,
    maxUses: editing?.maxUses ?? 0,
    expiresAt: editing?.expiresAt?.slice(0, 10) ?? "",
    isFeatured: editing?.isFeatured ?? false,
    active: editing?.active ?? true,
  }));

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateField<K extends keyof FormState>(
    key: K,
    value: FormState[K]
  ) {
    setForm((prev) => ({
      ...prev,
      [key]: value,
    }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (!form.code) {
      setError("Código obrigatório");
      return;
    }

    if (!form.expiresAt) {
      setError("Informe a validade");
      return;
    }

    if (form.discount < 1 || form.discount > 90) {
      setError("Desconto deve estar entre 1% e 90%");
      return;
    }

    try {
      setLoading(true);

      await onSave({
        code: form.code.toUpperCase(),
        discount: form.discount,
        maxUses: form.maxUses,
        expiresAt: form.expiresAt,
        isFeatured: form.isFeatured,
        active: form.active,
      });

      setForm({
        code: "",
        discount: 0,
        maxUses: 0,
        expiresAt: "",
        isFeatured: false,
        active: true,
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar o cupom.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="card p-4 sm:p-5">
      <h2 className="section-title mb-4">{editing ? `Editar ${editing.code}` : "Novo cupom"}</h2>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <label>
          <span className="label">Código</span>
          <input
            value={form.code}
            onChange={(e) => updateField("code", e.target.value.toUpperCase())}
            placeholder="Código"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            className="input"
          />
        </label>

        <label>
          <span className="label">Desconto (%)</span>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={90}
            value={form.discount || ""}
            onChange={(e) => updateField("discount", Number(e.target.value))}
            placeholder="Desconto (%)"
            className="input"
          />
        </label>

        <label>
          <span className="label">Limite de uso</span>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={form.maxUses || ""}
            onChange={(e) => updateField("maxUses", Number(e.target.value))}
            placeholder="Limite de uso"
            className="input"
          />
        </label>

        <label>
          <span className="label">Validade</span>
          <input
            type="date"
            value={form.expiresAt}
            onChange={(e) => updateField("expiresAt", e.target.value)}
            className="input"
          />
        </label>
      </div>

      <div className="mt-4 flex flex-col gap-x-8 sm:flex-row">
        <Switch
          label="Destacar no Hero"
          checked={form.isFeatured}
          onChange={(isFeatured) => updateField("isFeatured", isFeatured)}
        >
          Destacar no Hero
        </Switch>
        <Switch
          label="Cupom ativo"
          checked={form.active}
          onChange={(active) => updateField("active", active)}
        >
          Cupom ativo
        </Switch>
      </div>

      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="submit" disabled={loading} className="btn btn-primary min-w-28">
          {loading ? "Salvando..." : editing ? "Atualizar" : "Criar"}
        </button>
        {editing && (
          <button type="button" onClick={onCancel} className="btn">
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}
