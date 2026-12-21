import { ProductVariant } from "./types/types";

type Size = ProductVariant["size"];

export type FormVariant = { size: Size; stock: number };

/** Estoque lido da API ao abrir a edição. */
export type StockSnapshot = {
  stock: number;
  variants: FormVariant[];
};

export type StockPayload = {
  stock?: number;
  expectedStock?: number;
  variants?: Array<FormVariant & { expectedStock?: number }>;
  removedVariants?: Array<{ size: Size; expectedStock: number }>;
};

function sameVariants(current: FormVariant[], original: FormVariant[]) {
  return (
    current.length === original.length &&
    current.every((variant) =>
      original.some(
        (item) => item.size === variant.size && item.stock === variant.stock,
      ),
    )
  );
}

/**
 * Campos de estoque de uma edição. Nada é enviado quando o estoque não mudou,
 * para que salvar o produto nunca regrave uma leitura que ficou antiga.
 */
export function stockChanges(
  snapshot: StockSnapshot,
  stock: number,
  variants: FormVariant[],
): StockPayload {
  if (snapshot.variants.length === 0 && variants.length === 0) {
    return stock === snapshot.stock
      ? {}
      : { stock, expectedStock: snapshot.stock };
  }

  if (sameVariants(variants, snapshot.variants)) return {};

  return {
    // Conversão de produto simples: informa o estoque que será substituído.
    ...(snapshot.variants.length === 0
      ? { expectedStock: snapshot.stock }
      : {}),
    variants: variants.map((variant) => ({
      ...variant,
      expectedStock: snapshot.variants.find((item) => item.size === variant.size)
        ?.stock,
    })),
    removedVariants: snapshot.variants
      .filter((item) => !variants.some((variant) => variant.size === item.size))
      .map((item) => ({ size: item.size, expectedStock: item.stock })),
  };
}
