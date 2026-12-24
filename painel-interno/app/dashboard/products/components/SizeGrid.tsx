"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { money, type CommerceRules } from "@/lib/commerce";
import { parseMoney } from "@/lib/money";
import type { ProductVariant } from "../types/types";

type Size = ProductVariant["size"];

export type SizeSettings = Partial<Record<Size, { price: string; active: boolean }>>;

const DEFAULT = { price: "", active: true };
const SIZE_ORDER: Size[] = ["PP", "P", "M", "G", "GG"];

const parsePrice = (value: string) => {
  const number = parseMoney(value);
  return typeof number === "number" && number > 0 ? number : null;
};

/** Situação gravada de um tamanho, como o painel a leu. */
const readSetting = (variant: ProductVariant | undefined) => ({
  price: variant?.priceCents ? variant.priceCents / 100 : null,
  active: variant?.active !== false,
});

/**
 * Somente os tamanhos que o administrador mudou, com o valor lido para a API recusar
 * uma tela antiga. Preço vazio volta ao preço do produto; texto inválido interrompe o
 * salvamento em vez de apagar o preço.
 */
export function variantSettingsPayload(
  settings: SizeSettings,
  sizes: Size[],
  saved: ProductVariant[],
) {
  const changed = sizes.flatMap((size) => {
    const value = settings[size];
    if (!value) return [];
    const typed = parseMoney(value.price);
    if (typed === null || (typeof typed === "number" && typed <= 0)) {
      throw new Error(
        `Preço inválido no tamanho ${size}: "${value.price}". Use o formato 129,90 ou deixe em branco.`,
      );
    }
    const price = typed === "empty" ? null : typed;
    const before = readSetting(saved.find((item) => item.size === size));
    if (price === before.price && value.active === before.active) return [];
    return [
      {
        size,
        price,
        active: value.active,
        expectedPrice: before.price,
        expectedActive: before.active,
      },
    ];
  });
  return changed.length > 0 ? changed : undefined;
}

/** Preço e situação de cada tamanho, com o estoque interno ao lado. */
export default function SizeGrid({
  productId,
  price,
  wholesaleEnabled,
  variants,
  saved,
  settings,
  onChange,
}: {
  productId: string | null;
  price: number;
  wholesaleEnabled: boolean;
  variants: { size: Size; stock: number }[];
  saved: ProductVariant[];
  settings: SizeSettings;
  onChange: (next: SizeSettings) => void;
}) {
  const [rules, setRules] = useState<CommerceRules | null>(null);
  const [pending, setPending] = useState<Record<string, number>>({});
  const [pendingFailed, setPendingFailed] = useState(false);

  useEffect(() => {
    apiFetch<CommerceRules>("/commerce")
      .then(setRules)
      .catch(() => setRules(null));
  }, []);

  useEffect(() => {
    if (!productId) return;
    apiFetch<{ productId: string; size?: string | null; pending: number }[]>("/admin/supply")
      .then((items) => {
        const totals: Record<string, number> = {};
        for (const item of items) {
          if (item.productId !== productId) continue;
          const key = `${item.productId}|${item.size ?? ""}`;
          totals[key] = (totals[key] ?? 0) + item.pending;
        }
        setPending(totals);
        setPendingFailed(false);
      })
      // Sem a leitura, a coluna não mostra zero.
      .catch(() => setPendingFailed(true));
  }, [productId]);

  const update = (size: Size, change: Partial<{ price: string; active: boolean }>) =>
    onChange({ ...settings, [size]: { ...DEFAULT, ...settings[size], ...change } });

  return (
    <div>
      <p className="text-xs uppercase tracking-[0.2em] text-white/50 mb-2">
        Preço e estoque por tamanho
      </p>
      <div className="overflow-x-auto rounded-xl border border-white/10">
        <table data-size-grid className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs text-white/55">
            <tr>
              <th className="p-2">Tam.</th>
              <th className="p-2">Preço próprio</th>
              <th className="p-2">Varejo</th>
              <th className="p-2">Atacado</th>
              <th className="p-2 text-right">Físico</th>
              <th className="p-2 text-right">Reservado</th>
              <th className="p-2 text-right">Livre</th>
              <th className="p-2 text-right">A encomendar</th>
              <th className="p-2 text-center">Ativo</th>
            </tr>
          </thead>
          <tbody>
            {[...variants]
              .sort((a, b) => SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size))
              .map((variant) => {
              const value = settings[variant.size] ?? DEFAULT;
              const retail = parsePrice(value.price) ?? (Number.isFinite(price) ? price : 0);
              const discounted = rules
                ? (Math.round(retail * 100) - rules.wholesaleDiscountCents) / 100
                : null;
              const reserved =
                saved.find((item) => item.size === variant.size)?.reservedStock ?? 0;
              return (
                <tr key={variant.size} className="border-t border-white/10">
                  <td className="p-2 font-medium">{variant.size}</td>
                  <td className="p-2">
                    <input
                      aria-invalid={parseMoney(value.price) === null}
                      aria-label={`Preço do tamanho ${variant.size}`}
                      inputMode="decimal"
                      placeholder="Do produto"
                      className="input !w-28"
                      value={value.price}
                      onChange={(event) => update(variant.size, { price: event.target.value })}
                    />
                    {parseMoney(value.price) === null && (
                      <span className="block text-xs text-red-400">Valor inválido</span>
                    )}
                  </td>
                  <td className="p-2">{money(retail)}</td>
                  <td className="p-2">
                    {wholesaleEnabled && discounted !== null && discounted > 0
                      ? money(discounted)
                      : "Fora do atacado"}
                  </td>
                  <td className="p-2 text-right">{variant.stock}</td>
                  <td className="p-2 text-right">{reserved}</td>
                  <td className="p-2 text-right">{Math.max(0, variant.stock - reserved)}</td>
                  <td className="p-2 text-right">
                    {pendingFailed ? "—" : (pending[`${productId}|${variant.size}`] ?? 0)}
                  </td>
                  <td className="p-2 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Tamanho ${variant.size} à venda`}
                      className="h-5 w-5 accent-[var(--gold)]"
                      checked={value.active}
                      onChange={(event) => update(variant.size, { active: event.target.checked })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
