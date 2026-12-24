/** Regras comerciais compartilhadas. Dinheiro é calculado em centavos inteiros. */
import type { CommerceSettings, Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

export const MAX_LINE_QUANTITY = 999;

export type CommerceRules = Pick<
  CommerceSettings,
  | 'enabled'
  | 'wholesaleMinPieces'
  | 'wholesaleDiscountCents'
  | 'preparationMinDays'
  | 'preparationMaxDays'
>;

export const DEFAULT_RULES: CommerceRules = {
  enabled: false,
  wholesaleMinPieces: 6,
  wholesaleDiscountCents: 2500,
  preparationMinDays: 2,
  preparationMaxDays: 3,
};

export async function commerceRules(
  client: PrismaService | Prisma.TransactionClient,
): Promise<CommerceRules> {
  // Ausente apenas em testes unitários sem banco.
  const found = await client.commerceSettings?.findUnique({ where: { id: 1 } });
  return found ?? DEFAULT_RULES;
}

export const toCents = (value: number) => Math.round(value * 100);
export const fromCents = (cents: number) => cents / 100;

type PricedProduct = { price: number; wholesaleEnabled?: boolean };
type PricedVariant = { priceCents?: number | null } | null | undefined;

export const retailUnitCents = (product: PricedProduct, variant?: PricedVariant) =>
  variant?.priceCents ?? toCents(product.price);

/** `null`: a peça não é vendida no atacado. O preço nunca chega a zero. */
export function wholesaleUnitCents(
  rules: CommerceRules,
  product: PricedProduct,
  variant?: PricedVariant,
) {
  if (!rules.enabled || product.wholesaleEnabled === false) return null;
  const unit = retailUnitCents(product, variant) - rules.wholesaleDiscountCents;
  return unit > 0 ? unit : null;
}

type StockRow = { stock: number; reservedStock?: number };
type VariantRow = StockRow & {
  priceCents?: number | null;
  active?: boolean;
  onDemand?: boolean;
  size?: string;
};
type ProductRow = StockRow & {
  price: number;
  active?: boolean;
  wholesaleEnabled?: boolean;
  variants?: VariantRow[];
};

const free = (row: StockRow) => Math.max(0, row.stock - (row.reservedStock ?? 0));
const SIZE_ORDER = ['PP', 'P', 'M', 'G', 'GG'];

/**
 * Disponibilidade publicada. `available` é a informação comercial; `maxQuantity` é o
 * limite do estoque, informado somente com o modelo desligado. `stock` mantém o
 * contrato anterior: a quantidade livre com o modelo desligado e, ligado, apenas 1 ou
 * 0, sem nenhuma quantidade física.
 */
function availabilityOf(rules: CommerceRules, units: number, active: boolean) {
  const available = active && (rules.enabled || units > 0);
  if (rules.enabled) return { available, maxQuantity: null, stock: available ? 1 : 0 };
  const stock = active ? units : 0;
  return { available, maxQuantity: stock, stock };
}

/** Variação como a loja a enxerga: sem estoque físico ligado e com o preço resolvido. */
export function publicVariant<V extends VariantRow>(
  rules: CommerceRules,
  product: PricedProduct & { active?: boolean },
  variant: V,
) {
  const { reservedStock, priceCents, onDemand, ...rest } = variant;
  void reservedStock;
  void priceCents;
  void onDemand;
  const wholesale = wholesaleUnitCents(rules, product, variant);
  return {
    ...rest,
    ...availabilityOf(rules, free(variant), product.active !== false && variant.active !== false),
    price: fromCents(retailUnitCents(product, variant)),
    wholesalePrice: wholesale === null ? null : fromCents(wholesale),
  };
}

/** Tamanhos que aparecem na loja, na ordem PP a GG. */
function visibleVariants<V extends VariantRow>(rules: CommerceRules, variants: V[]) {
  return variants
    .filter((variant) => variant.active !== false)
    .filter((variant) => rules.enabled || !variant.onDemand || free(variant) > 0)
    .sort((a, b) => SIZE_ORDER.indexOf(a.size ?? '') - SIZE_ORDER.indexOf(b.size ?? ''));
}

export function publicProduct<P extends ProductRow>(rules: CommerceRules, product: P) {
  const { reservedStock, variants: all, ...rest } = product;
  void reservedStock;
  const variants = visibleVariants(rules, all ?? []).map((variant) =>
    publicVariant(rules, product, variant),
  );
  const wholesale = wholesaleUnitCents(rules, product);
  const active = product.active !== false;
  return {
    ...rest,
    ...availabilityOf(
      rules,
      // Mesmo total agregado que a loja recebia antes.
      free(product),
      // Sem nenhum tamanho à venda, o produto com grade fica indisponível.
      active && (!all?.length || variants.some((variant) => variant.available)),
    ),
    wholesalePrice: wholesale === null ? null : fromCents(wholesale),
    madeToOrder: rules.enabled,
    variants,
  };
}

/** Unidades que ainda não saíram do estoque físico e dependem do fornecedor. */
export function pendingQuantity(item: { quantity: number; allocatedQuantity?: number | null }) {
  // Só a separação física encerra a pendência; situação e anotações não.
  return Math.max(0, item.quantity - (item.allocatedQuantity ?? item.quantity));
}

export const SUPPLY_STATUSES = [
  'AWAITING_SUPPLIER',
  'SUPPLIER_CONFIRMED',
  'RECEIVED',
  'SUPPLIER_UNAVAILABLE',
  'CONTACT_CUSTOMER',
  'RESOLVED',
] as const;

/** Horário de Brasília, sem horário de verão. */
const LOCAL_OFFSET_MS = 3 * 60 * 60 * 1000;

/** Fim do último dia útil do prazo, contado do pagamento. Feriados não são descontados. */
export function preparationDueAt(paidAt: Date, maxDays: number) {
  const day = new Date(paidAt.getTime() - LOCAL_OFFSET_MS);
  for (let counted = 0; counted < maxDays; ) {
    day.setUTCDate(day.getUTCDate() + 1);
    if (day.getUTCDay() !== 0 && day.getUTCDay() !== 6) counted += 1;
  }
  day.setUTCHours(23, 59, 59, 999);
  return new Date(day.getTime() + LOCAL_OFFSET_MS);
}

/** Atraso só existe com peça pendente em pedido pago. */
export function preparationStatus(
  order: { paidAt?: Date | null; preparationMaxDays?: number | null },
  pending: number,
  now = new Date(),
) {
  const dueAt =
    order.paidAt && order.preparationMaxDays
      ? preparationDueAt(order.paidAt, order.preparationMaxDays)
      : null;
  return { dueAt, overdue: pending > 0 && dueAt !== null && now > dueAt };
}
