import type { CommerceRules } from "@/lib/commerce";
import { retailCents, toCents, wholesaleCents } from "./catalog";
import { type Size, SIZES } from "./draft";
import type { Product } from "./types/types";

/** Conta em centavos inteiros. Percentual em centésimos de ponto: 10,5% = 1050. */
export type Operation =
  | { type: "set"; cents: number }
  | { type: "add"; cents: number }
  | { type: "percent"; hundredths: number };

/** `all`: preço-base e tamanhos personalizados. Senão, só os tamanhos marcados. */
export type Scope = "all" | Size[];

export type Line = {
  /** `null` é o preço-base, seguido por todo tamanho sem preço próprio. */
  size: Size | null;
  before: number;
  after: number;
  /** Preço próprio gravado antes, em centavos; vazio acompanha o preço-base. */
  ownBefore: number | null;
  ownAfter: number | null;
  wholesale: number | null;
  error: string | null;
  warning: string | null;
};

export type Plan = { product: Product; lines: Line[]; invalid: boolean };

const MAX_CENTS = 100_000_000;

export function calculate(operation: Operation, cents: number): number {
  switch (operation.type) {
    case "set":
      return operation.cents;
    case "add":
      return cents + operation.cents;
    case "percent":
      return Math.round((cents * (10_000 + operation.hundredths)) / 10_000);
  }
}

function check(
  before: number,
  after: number,
  wholesaleBefore: number | null,
  wholesaleAfter: number | null,
): Pick<Line, "error" | "warning"> {
  if (after <= 0) return { error: "Preço zerado ou negativo", warning: null };
  if (after > MAX_CENTS) return { error: "Acima do limite", warning: null };
  if (wholesaleBefore !== null && wholesaleAfter === null) {
    return { error: null, warning: "Sai do atacado: o desconto é maior que o preço" };
  }
  if (after * 2 < before || after > before * 2) {
    return { error: null, warning: "Mudança maior que a metade ou o dobro" };
  }
  return { error: null, warning: null };
}

/** Simulação: nada é gravado aqui. Produtos sem nenhuma mudança ficam com a lista vazia. */
export function simulate(
  product: Product,
  scope: Scope,
  operation: Operation,
  rules: CommerceRules | undefined,
): Plan {
  const variants = [...(product.variants ?? [])].sort(
    (a, b) => SIZES.indexOf(a.size) - SIZES.indexOf(b.size),
  );
  const participates = product.wholesaleEnabled !== false;
  const base = toCents(product.price);
  const lines: Line[] = [];

  function push(size: Size | null, before: number, after: number, ownBefore: number | null) {
    const wholesale = wholesaleCents(rules, after, participates);
    lines.push({
      size,
      before,
      after,
      ownBefore,
      ownAfter: size === null ? null : after,
      wholesale,
      ...check(before, after, wholesaleCents(rules, before, participates), wholesale),
    });
  }

  if (scope === "all") {
    const next = calculate(operation, base);
    if (next !== base) push(null, base, next, null);
    for (const variant of variants) {
      if (!variant.priceCents) continue;
      const after = calculate(operation, variant.priceCents);
      if (operation.type === "set") {
        // Um só preço para o produto: o tamanho volta a acompanhar o preço-base.
        push(variant.size, variant.priceCents, after, variant.priceCents);
        lines[lines.length - 1].ownAfter = null;
      } else if (after !== variant.priceCents) {
        push(variant.size, variant.priceCents, after, variant.priceCents);
      }
    }
  } else {
    for (const variant of variants) {
      if (!scope.includes(variant.size)) continue;
      const before = retailCents(product, variant);
      const after = calculate(operation, before);
      if (after !== before) push(variant.size, before, after, variant.priceCents ?? null);
    }
  }
  return { product, lines, invalid: lines.some((line) => line.error !== null) };
}

const reais = (cents: number | null) => (cents === null ? null : cents / 100);

/** Só preços, cada um com o valor lido. Estoque, fotos e textos não entram no pedido. */
export function pricePayload(plan: Plan) {
  const base = plan.lines.find((line) => line.size === null);
  const sizes = plan.lines.filter((line) => line.size !== null);
  return {
    slug: plan.product.slug,
    ...(base ? { price: base.after / 100, expectedPrice: plan.product.price } : {}),
    ...(sizes.length > 0
      ? {
          variantSettings: sizes.map((line) => ({
            size: line.size,
            price: reais(line.ownAfter),
            expectedPrice: reais(line.ownBefore),
          })),
        }
      : {}),
  };
}

/** Caminho de volta, a partir do produto como ficou gravado. */
export function reversal(plan: Plan, stored: Product): Plan {
  return {
    product: stored,
    invalid: false,
    lines: plan.lines.map((line) => ({
      ...line,
      before: line.after,
      after: line.before,
      ownBefore: line.ownAfter,
      ownAfter: line.ownBefore,
      error: null,
      warning: null,
    })),
  };
}
