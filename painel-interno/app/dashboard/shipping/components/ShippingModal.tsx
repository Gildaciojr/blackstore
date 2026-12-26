"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { notify } from "@/components/ui/feedback";
import MoneyInput from "@/components/ui/MoneyInput";
import { apiFetch } from "@/lib/api";
import { moneyInput, parseMoney } from "@/lib/money";
import { ShippingRate } from "../types/types";

type Props = {
  onClose: () => void;
  onSuccess: () => Promise<void>;
  initialData?: ShippingRate | null;
};

export default function ShippingModal({
  onClose,
  onSuccess,
  initialData,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState(() => ({
    name: initialData?.name ?? "",
    method: initialData?.method ?? "",
    price: initialData ? moneyInput(initialData.price) : "",
    minDays: initialData ? String(initialData.minDays) : "",
    maxDays: initialData ? String(initialData.maxDays) : "",
    cepPrefix: initialData?.cepPrefix || "",
  }));

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setError(null);

    if (!form.name || !form.method) {
      setError("Preencha nome e método.");
      return;
    }
    const price = parseMoney(form.price);
    if (typeof price !== "number") {
      setError("Informe o preço, por exemplo 19,90. Para frete grátis, use 0,00.");
      return;
    }
    if (!/^\d+$/.test(form.minDays) || !/^\d+$/.test(form.maxDays)) {
      setError("Informe os prazos em dias inteiros.");
      return;
    }

    try {
      setLoading(true);

      const payload = {
        name: form.name,
        method: form.method,
        price,
        minDays: Number(form.minDays),
        maxDays: Number(form.maxDays),
        cepPrefix: form.cepPrefix || null,
      };

      if (initialData) {
        await apiFetch(`/admin/shipping/${initialData.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/admin/shipping`, {
          method: "POST",
          body: JSON.stringify(payload),
        });
      }

      await onSuccess();
      notify("Frete salvo.");
      onClose();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar o frete.");
    } finally {
      setLoading(false);
    }
  }

  const field = (
    label: string,
    key: "name" | "method" | "minDays" | "maxDays" | "cepPrefix",
    numeric = false,
  ) => (
    <label className="block">
      <span className="label">{label}</span>
      <input
        value={form[key]}
        inputMode={numeric ? "numeric" : undefined}
        autoComplete="off"
        onChange={(e) => setForm({ ...form, [key]: e.target.value })}
        className="input"
      />
    </label>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      width="sm:max-w-xl"
      title={initialData ? "Editar frete" : "Novo frete"}
      footer={
        <>
          <button type="button" onClick={onClose} className="btn">
            Cancelar
          </button>
          <button type="submit" form="shipping-form" disabled={loading} className="btn btn-primary">
            {loading && <Loader2 size={16} aria-hidden className="animate-spin" />}
            {loading ? "Salvando..." : "Salvar"}
          </button>
        </>
      }
    >
      <form
        id="shipping-form"
        onSubmit={handleSubmit}
        noValidate
        className="grid gap-4 sm:grid-cols-2"
      >
        <div className="sm:col-span-2">{field("Nome", "name")}</div>
        {field("Método", "method")}
        <label className="block">
          <span className="label">Preço</span>
          <MoneyInput
            value={form.price}
            placeholder="0,00"
            onValue={(price) => setForm((current) => ({ ...current, price }))}
          />
        </label>
        {field("Dias mínimos", "minDays", true)}
        {field("Dias máximos", "maxDays", true)}
        <div className="sm:col-span-2">{field("Prefixo de CEP (opcional)", "cepPrefix", true)}</div>
        {error && (
          <p role="alert" className="field-error sm:col-span-2">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
