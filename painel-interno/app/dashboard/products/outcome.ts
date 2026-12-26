import { ApiError } from "@/lib/api";
import type { updatePayload } from "./draft";
import type { Product } from "./types/types";

/** Só uma recusa 4xx garante que nada foi gravado. O resto pode ter chegado à API. */
export const isUnknown = (failure: unknown) =>
  !(failure instanceof ApiError && failure.status >= 400 && failure.status < 500 && failure.status !== 408);

/** A gravação pode ter acontecido: não é sucesso nem falha. */
export class UnconfirmedSave extends Error {}

const same = (a: string[], b: string[]) => [...a].sort().join("\n") === [...b].sort().join("\n");

/** Tudo o que foi enviado está gravado? */
export function isStored(payload: ReturnType<typeof updatePayload>, product: Product): boolean {
  const variant = (size: string) => product.variants?.find((item) => item.size === size);
  const fields = [
    payload.slug === undefined || payload.slug === product.slug,
    payload.name === undefined || payload.name === product.name,
    payload.description === undefined || payload.description === (product.description ?? ""),
    payload.categoryId === undefined || payload.categoryId === product.categoryId,
    payload.price === undefined || payload.price === product.price,
    payload.oldPrice === undefined || payload.oldPrice === (product.oldPrice || null),
    payload.active === undefined || payload.active === (product.active !== false),
    payload.wholesaleEnabled === undefined ||
      payload.wholesaleEnabled === (product.wholesaleEnabled !== false),
    payload.image === undefined || payload.image === product.image,
    payload.medias === undefined ||
      same(payload.medias, (product.medias ?? []).map((media) => media.url)),
    payload.stock === undefined || payload.stock === product.stock,
    (payload.variants ?? []).every((item) => variant(item.size)?.stock === item.stock),
    (payload.removedVariants ?? []).every((item) => variant(item.size)?.stock === 0),
    (payload.variantSettings ?? []).every((item) => {
      const stored = variant(item.size);
      if (!stored) return false;
      const price = stored.priceCents ? stored.priceCents / 100 : null;
      return price === item.price && (stored.active !== false) === item.active;
    }),
  ];
  return fields.every(Boolean);
}
