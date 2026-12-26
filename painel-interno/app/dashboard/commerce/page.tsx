"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { ask, notify } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import { RowsSkeleton } from "@/components/ui/states";
import Switch from "@/components/ui/Switch";
import { apiFetch } from "@/lib/api";
import { money, type CommerceRules } from "@/lib/commerce";
import { moneyInput, parseMoney } from "@/lib/money";
import { refreshResource } from "@/lib/resource";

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
      !(await ask({
        tone: "primary",
        title: "Ligar o atacado e a venda sob encomenda?",
        description:
          "A loja passa a aceitar pedidos de peças sem estoque. Depois disso, o sistema não deve voltar para a versão anterior.",
        confirmText: "Ligar",
      }))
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
      void refreshResource("/commerce");
      setMessage(null);
      notify("Configurações salvas.");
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

  const dirty =
    form !== null && saved !== null && JSON.stringify(form) !== JSON.stringify(toForm(saved));

  const field = (
    label: string,
    key: Exclude<keyof Form, "enabled">,
    mode: "decimal" | "numeric",
    help?: string,
  ) => (
    <label className="block">
      <span className="label">{label}</span>
      <input
        className="input tabular-nums"
        inputMode={mode}
        autoComplete="off"
        value={form?.[key] ?? ""}
        onChange={(event) => setForm((current) => current && { ...current, [key]: event.target.value })}
      />
      {help && <span className="hint block">{help}</span>}
    </label>
  );

  return (
    <section className="max-w-3xl space-y-5">
      <PageHeader
        title="Atacado e encomenda"
        description="Valem para novos pedidos. Pedidos feitos guardam o preço e o prazo da compra."
      />

      {!form && !message && <RowsSkeleton rows={1} height={320} />}

      {form && (
        <form onSubmit={save} className="card">
          <div className="border-b border-[var(--line)] p-4 sm:p-6">
            <Switch
              label="Atacado e venda sob encomenda"
              checked={form.enabled}
              onChange={(enabled) => setForm({ ...form, enabled })}
            >
              <span className="font-medium">Atacado e venda sob encomenda</span>
              <span className="block text-[13px] text-[var(--muted2)]">
                Desligado, a loja vende somente o que há em estoque.
              </span>
            </Switch>
          </div>

          <div className="grid gap-5 p-4 sm:grid-cols-2 sm:p-6">
            {field("Mínimo de peças no atacado", "minPieces", "numeric")}
            {field(
              "Desconto por peça (R$)",
              "discount",
              "decimal",
              saved ? `Em vigor: ${money(saved.wholesaleDiscountCents / 100)}` : undefined,
            )}
            {field("Preparação mínima (dias úteis)", "minDays", "numeric")}
            {field("Preparação máxima (dias úteis)", "maxDays", "numeric")}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[var(--line)] p-4 sm:px-6">
            {dirty && (
              <p className="mr-auto flex items-center gap-2 text-sm text-[var(--muted)]">
                <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--gold)]" />
                Alterações não salvas
              </p>
            )}
            <button type="submit" disabled={saving} className="btn btn-primary min-w-28">
              {saving && <Loader2 size={16} aria-hidden className="animate-spin" />}
              {saving ? "Salvando..." : "Salvar"}
            </button>
          </div>
        </form>
      )}

      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={message.ok ? "text-sm text-emerald-300" : "text-sm text-red-300"}
        >
          {message.text}
        </p>
      )}
    </section>
  );
}
