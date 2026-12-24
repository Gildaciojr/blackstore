"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { money, type CommerceRules } from "@/lib/commerce";
import { moneyInput, parseMoney } from "@/lib/money";

/** A leitura guarda a versão, devolvida ao salvar. */
type Saved = CommerceRules & { updatedAt: string };

type Form = {
  enabled: boolean;
  minPieces: string;
  discount: string;
  minDays: string;
  maxDays: string;
};

const toForm = (rules: CommerceRules): Form => ({
  enabled: rules.enabled,
  minPieces: String(rules.wholesaleMinPieces),
  discount: moneyInput(rules.wholesaleDiscountCents / 100),
  minDays: String(rules.preparationMinDays),
  maxDays: String(rules.preparationMaxDays),
});

export default function CommercePage() {
  const [form, setForm] = useState<Form | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const rules = await apiFetch<Saved>("/commerce");
      setSaved(rules);
      setForm(toForm(rules));
    } catch {
      setMessage({ ok: false, text: "Não foi possível carregar as configurações." });
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  /** Somente o que mudou; texto inválido ou vazio nunca vira zero. */
  function changes(current: Form, before: Saved) {
    const whole = (text: string, label: string) => {
      if (!/^\d+$/.test(text.trim())) throw new Error(`${label}: informe um número inteiro.`);
      return Number(text);
    };
    const discount = parseMoney(current.discount);
    if (typeof discount !== "number") {
      throw new Error("Desconto por peça: informe um valor, por exemplo 25,00.");
    }
    const next: Omit<CommerceRules, "enabled"> & { enabled: boolean } = {
      enabled: current.enabled,
      wholesaleMinPieces: whole(current.minPieces, "Mínimo de peças"),
      wholesaleDiscountCents: Math.round(discount * 100),
      preparationMinDays: whole(current.minDays, "Prazo mínimo"),
      preparationMaxDays: whole(current.maxDays, "Prazo máximo"),
    };
    return Object.fromEntries(
      (Object.keys(next) as (keyof CommerceRules)[])
        .filter((key) => next[key] !== before[key])
        .map((key) => [key, next[key]]),
    );
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form || !saved || saving) return;
    let changed: Record<string, unknown>;
    try {
      changed = changes(form, saved);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : "Valor inválido." });
      return;
    }
    if (Object.keys(changed).length === 0) {
      setMessage({ ok: true, text: "Nada mudou." });
      return;
    }
    if (
      changed.enabled === true &&
      !window.confirm(
        "Ligar o atacado e a venda sob encomenda? A loja passa a aceitar pedidos de peças sem estoque. Depois disso, o sistema não deve voltar para a versão anterior.",
      )
    ) {
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const rules = await apiFetch<Saved>("/admin/commerce", {
        method: "PATCH",
        body: JSON.stringify({ ...changed, expectedUpdatedAt: saved.updatedAt }),
      });
      setSaved(rules);
      setForm(toForm(rules));
      setMessage({ ok: true, text: "Configurações salvas." });
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : "Não foi possível salvar.",
      });
      await load();
    } finally {
      setSaving(false);
    }
  }

  const field = (label: string, key: Exclude<keyof Form, "enabled">, help?: string) => (
    <label className="block text-sm">
      <span className="mb-1 block text-xs uppercase tracking-[0.2em] text-white/60">{label}</span>
      <input
        className="input"
        inputMode="decimal"
        value={form?.[key] ?? ""}
        onChange={(event) => setForm((current) => current && { ...current, [key]: event.target.value })}
      />
      {help && <span className="mt-1 block text-xs text-white/50">{help}</span>}
    </label>
  );

  return (
    <section className="mx-auto w-full max-w-3xl space-y-6 py-6">
      <h1 className="text-3xl font-light">Atacado e encomenda</h1>

      {!form && !message && <p>Carregando...</p>}
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={message.ok ? "text-sm text-emerald-300" : "text-sm text-red-400"}
        >
          {message.text}
        </p>
      )}

      {form && (
        <form onSubmit={save} className="bs-glass space-y-5 rounded-3xl p-5 sm:p-8">
          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-1 h-5 w-5 accent-[var(--gold)]"
              checked={form.enabled}
              onChange={(event) => setForm({ ...form, enabled: event.target.checked })}
            />
            <span>
              Atacado e venda sob encomenda ligados
              <span className="block text-xs text-white/55">
                Desligado, a loja vende somente o que há em estoque, como antes.
              </span>
            </span>
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {field("Mínimo de peças no atacado", "minPieces")}
            {field(
              "Desconto por peça (R$)",
              "discount",
              saved ? `Em vigor: ${money(saved.wholesaleDiscountCents / 100)}` : undefined,
            )}
            {field("Preparação: mínimo (dias úteis)", "minDays")}
            {field("Preparação: máximo (dias úteis)", "maxDays")}
          </div>

          <p className="text-xs text-white/55">
            Mudanças valem para novos pedidos. Pedidos feitos guardam o preço e o prazo da compra.
          </p>

          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-[var(--gold)] px-8 py-3 text-sm font-medium text-black disabled:opacity-50"
          >
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </form>
      )}
    </section>
  );
}
