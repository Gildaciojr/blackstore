import { publicProduct, publicVariant, type CommerceRules } from './commerce';

type ProductRow = Parameters<typeof publicProduct>[1];
type VariantRow = Parameters<typeof publicVariant>[2];

type OrderItemRow = {
  product?: ProductRow | null;
  variant?: VariantRow | null;
  allocatedQuantity?: number | null;
  supplyStatus?: string | null;
  supplyEvents?: unknown;
};

/** Pedido como o cliente o enxerga: sem estoque, separação ou notas internas. */
export function publicOrder<O extends { items?: OrderItemRow[] }>(rules: CommerceRules, order: O) {
  if (!order.items) return order;
  return {
    ...order,
    items: order.items.map((item) => {
      const { allocatedQuantity, supplyStatus, supplyEvents, product, variant, ...rest } = item;
      void allocatedQuantity;
      void supplyStatus;
      void supplyEvents;
      return {
        ...rest,
        ...(product ? { product: publicProduct(rules, product) } : {}),
        ...(variant && product
          ? { variant: publicVariant(rules, product, variant) }
          : { variant: variant ?? null }),
      };
    }),
  };
}
