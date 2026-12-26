"use client";

import { useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import MoneyInput from "@/components/ui/MoneyInput";
import Switch from "@/components/ui/Switch";
import { money, type CommerceRules } from "@/lib/commerce";
import { moneyInput, parseMoney } from "@/lib/money";
import { useResource } from "@/lib/resource";
import { toCents, wholesaleCents } from "../catalog";
import {
  type DraftErrors,
  EMPTY_SIZE,
  priceOf,
  type ProductDraft,
  type Size,
  type SizeDraft,
  SIZES,
  sizesOf,
} from "../draft";
import type { Product } from "../types/types";

type SupplyRow = { productId: string; size?: string | null; pending: number };

const COLUMNS =
  "@3xl:grid-cols-[28px_36px_minmax(140px,1.4fr)_minmax(92px,1fr)_88px_68px_52px_68px_44px]";

/** Preço, estoque e venda de cada tamanho, no mesmo quadro. */
export default function SizeGrid({
  saved,
  draft,
  errors,
  onChange,
}: {
  saved: Product | null;
  draft: ProductDraft;
  errors: DraftErrors;
  onChange: (sizes: ProductDraft["sizes"]) => void;
}) {
  const rules = useResource<CommerceRules>("/commerce");
  const supply = useResource<SupplyRow[]>("/admin/supply");
  const [selected, setSelected] = useState<Size[]>([]);
  const [bulk, setBulk] = useState("");
  const [bulkError, setBulkError] = useState(false);

  const present = sizesOf(draft);
  const missing = SIZES.filter((size) => !present.includes(size));
  const base = priceOf(draft.price);
  const custom = present.filter((size) => draft.sizes[size]?.price.trim());
  const chosen = selected.filter((size) => present.includes(size));

  const patch = (sizes: Size[], change: Partial<SizeDraft>) =>
    onChange({
      ...draft.sizes,
      ...Object.fromEntries(
        sizes.map((size) => [size, { ...EMPTY_SIZE, ...draft.sizes[size], ...change }]),
      ),
    });

  function applyBulk() {
    const value = parseMoney(bulk);
    if (typeof value !== "number" || value <= 0) {
      setBulkError(true);
      return;
    }
    patch(chosen, { price: moneyInput(value) });
    setBulk("");
    setBulkError(false);
    setSelected([]);
  }

  return (
    <div data-size-grid className="@container">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label className="flex min-h-10 cursor-pointer items-center gap-2.5 pr-2 text-sm text-[var(--muted)]">
          <input
            type="checkbox"
            className="h-5 w-5 accent-[var(--gold)]"
            checked={chosen.length === present.length && present.length > 0}
            onChange={(event) => setSelected(event.target.checked ? present : [])}
          />
          Todos os tamanhos
        </label>
        <button
          type="button"
          onClick={() => patch(present, { price: "" })}
          disabled={custom.length === 0}
          className="btn ml-auto"
        >
          <RotateCcw size={15} aria-hidden />
          Usar o preço-base em todos
        </button>
      </div>

      {chosen.length > 0 && (
        <div className="bs-in mb-3 flex flex-wrap items-start gap-2 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold-soft)] p-3">
          <p className="w-full text-sm @xl:w-auto @xl:self-center">
            Mesmo preço para <strong>{chosen.join(", ")}</strong>
          </p>
          <div className="min-w-32 flex-1 @xl:max-w-44">
            <MoneyInput
              aria-label="Preço para os tamanhos marcados"
              aria-invalid={bulkError}
              placeholder="0,00"
              value={bulk}
              onValue={(value) => {
                setBulk(value);
                setBulkError(false);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter") return;
                event.preventDefault();
                applyBulk();
              }}
            />
            {bulkError && <p className="field-error">Informe um preço, por exemplo 129,90.</p>}
          </div>
          <button type="button" onClick={applyBulk} className="btn btn-primary">
            Aplicar
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-[var(--line)]">
        <div
          aria-hidden
          className={`hidden gap-3 border-b border-[var(--line)] px-3 py-2.5 text-[12.5px] text-[var(--muted2)] @3xl:grid ${COLUMNS}`}
        >
          <span />
          <span>Tam.</span>
          <span>Preço varejo</span>
          <span>Preço atacado</span>
          <span>Estoque físico</span>
          <span className="text-right">Reservado</span>
          <span className="text-right">Livre</span>
          <span className="text-right">Pendente</span>
          <span>À venda</span>
        </div>

        {present.map((size) => {
          const value = draft.sizes[size] ?? EMPTY_SIZE;
          const isCustom = value.price.trim() !== "";
          const own = priceOf(value.price);
          const retail = isCustom ? own : base;
          const wholesale = wholesaleCents(rules.data, toCents(retail), draft.wholesaleEnabled);
          const reserved =
            saved?.variants?.find((variant) => variant.size === size)?.reservedStock ?? 0;
          const units = /^\d+$/.test(value.stock.trim()) ? Number(value.stock) : 0;
          const pending = (supply.data ?? [])
            .filter((item) => item.productId === saved?.id && item.size === size)
            .reduce((sum, item) => sum + item.pending, 0);
          const far =
            Number.isFinite(own) && Number.isFinite(base) && (own * 2 < base || own > base * 2);
          const priceError = errors[`price-${size}`];
          const stockError = errors[`stock-${size}`];
          return (
            <div
              key={size}
              role="group"
              aria-label={`Tamanho ${size}`}
              data-size={size}
              className={`grid grid-cols-[28px_40px_1fr_auto] items-start gap-x-3 gap-y-3 border-b border-[var(--line)] px-3 py-3 last:border-b-0 @3xl:items-center ${COLUMNS} ${
                value.active ? "" : "bg-white/[.02]"
              }`}
            >
              <label className="-m-2 flex h-11 w-11 cursor-pointer items-center justify-center self-center">
                <input
                  type="checkbox"
                  aria-label={`Marcar o tamanho ${size}`}
                  className="h-5 w-5 accent-[var(--gold)]"
                  checked={selected.includes(size)}
                  onChange={() =>
                    setSelected((current) =>
                      current.includes(size)
                        ? current.filter((item) => item !== size)
                        : [...current, size],
                    )
                  }
                />
              </label>
              <span
                className={`self-center text-base font-semibold ${value.active ? "" : "text-white/55"}`}
              >
                {size}
              </span>

              <div className="col-span-4 row-start-2 grid grid-cols-2 gap-3 @3xl:contents">
                <div className="min-w-0">
                  <span aria-hidden className="mb-1 block text-xs text-[var(--muted2)] @3xl:hidden">
                    Preço varejo
                  </span>
                  <div className="relative">
                    <MoneyInput
                      aria-label={`Preço do tamanho ${size}`}
                      aria-invalid={Boolean(priceError)}
                      placeholder={Number.isFinite(base) ? moneyInput(base) : "0,00"}
                      value={value.price}
                      onValue={(price) => patch([size], { price })}
                      className={
                        isCustom ? "!border-[var(--gold)]/70 !pr-11 font-medium" : ""
                      }
                    />
                    {isCustom && (
                      <button
                        type="button"
                        onClick={() => patch([size], { price: "" })}
                        aria-label={`Voltar o tamanho ${size} ao preço-base`}
                        title="Voltar ao preço-base"
                        className="absolute right-0 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-[var(--gold)] hover:text-[var(--gold-2)]"
                      >
                        <RotateCcw size={15} aria-hidden />
                      </button>
                    )}
                  </div>
                  <p
                    className={`mt-1 text-xs ${isCustom ? "text-[var(--gold-2)]" : "text-[var(--muted2)]"}`}
                  >
                    {isCustom ? "Personalizado" : "Preço-base"}
                  </p>
                  {priceError && (
                    <p role="alert" className="field-error">
                      {priceError}
                    </p>
                  )}
                  {!priceError && far && (
                    <p className="mt-1 text-xs text-amber-300">Muito diferente do preço-base</p>
                  )}
                </div>
                <div className="hidden text-sm tabular-nums @3xl:block">
                  <Wholesale rules={rules.data} cents={wholesale} on={draft.wholesaleEnabled} />
                </div>
                <div className="min-w-0">
                  <span aria-hidden className="mb-1 block text-xs text-[var(--muted2)] @3xl:hidden">
                    Estoque físico
                  </span>
                  <input
                    aria-label={`Estoque físico do tamanho ${size}`}
                    aria-invalid={Boolean(stockError)}
                    inputMode="numeric"
                    autoComplete="off"
                    className="input tabular-nums"
                    value={value.stock}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => patch([size], { stock: event.target.value })}
                  />
                  {stockError && (
                    <p role="alert" className="field-error">
                      {stockError}
                    </p>
                  )}
                </div>
              </div>

              <div className="col-span-4 row-start-3 grid grid-cols-[1.5fr_1fr_1fr_1fr] gap-2 text-sm tabular-nums @3xl:contents">
                <span className="@3xl:hidden">
                  <Caption>Atacado</Caption>
                  <Wholesale rules={rules.data} cents={wholesale} on={draft.wholesaleEnabled} />
                </span>
                <span className="@3xl:text-right">
                  <Caption>Reservado</Caption>
                  {reserved}
                </span>
                <span
                  className={`@3xl:text-right ${units - reserved > 0 ? "text-emerald-300" : ""}`}
                >
                  <Caption>Livre</Caption>
                  {Math.max(0, units - reserved)}
                </span>
                <span className={`@3xl:text-right ${pending > 0 ? "text-amber-300" : ""}`}>
                  <Caption>Pendente</Caption>
                  {supply.data ? pending : "—"}
                </span>
              </div>

              <div className="col-start-4 row-start-1 justify-self-end self-center @3xl:col-start-auto @3xl:row-start-auto">
                <Switch
                  label={`Tamanho ${size} à venda`}
                  checked={value.active}
                  onChange={(active) => patch([size], { active })}
                />
              </div>
            </div>
          );
        })}
      </div>

      {missing.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[var(--muted2)]">
          Acrescentar tamanho
          {missing.map((size) => (
            <button key={size} type="button" onClick={() => patch([size], {})} className="chip">
              <Plus size={14} aria-hidden />
              {size}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** No celular cada valor leva o próprio nome; no quadro largo, o cabeçalho já diz. */
function Caption({ children }: { children: React.ReactNode }) {
  return (
    <span className="block text-xs text-[var(--muted2)] @3xl:sr-only">{children} </span>
  );
}

function Wholesale({
  rules,
  cents,
  on,
}: {
  rules: CommerceRules | undefined;
  cents: number | null;
  on: boolean;
}) {
  if (!rules) return <>—</>;
  if (!rules.enabled) return <span className="text-[var(--muted2)]">Desligado</span>;
  if (!on || cents === null) return <span className="text-[var(--muted2)]">Fora do atacado</span>;
  return <>{money(cents / 100)}</>;
}
