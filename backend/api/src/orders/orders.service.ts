import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  ConflictException,
} from '@nestjs/common';
import { isArchivedAddress } from '../address/archived-address';
import { Prisma, ReservationStatus, type SalesChannel } from '@prisma/client';
import {
  commerceRules,
  fromCents,
  retailUnitCents,
  wholesaleUnitCents,
} from '../commerce/commerce';
import { publicOrder } from '../commerce/public-order';
import { PrismaService } from '../prisma/prisma.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { matchShippingQuote, quoteShipping } from '../shipping/shipping.rules';
import { orderReservationMs, paymentDrainMode } from './reservation.config';

const orderDetails = {
  customer: {
    select: {
      id: true,
      name: true,
      surname: true,
      email: true,
      phone: true,
      cpf: true,
      createdAt: true,
    },
  },
  address: true,
  items: {
    include: {
      product: { include: { medias: true, category: true, variants: true } },
      variant: true,
    },
  },
  payment: true,
  events: {
    select: { id: true, status: true, carrier: true, trackingCode: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  },
} satisfies Prisma.OrderInclude;

const CART_CHANGED_MESSAGE =
  'Sua sacola mudou. Confira os itens, as quantidades e o total antes de finalizar.';

/** O pedido usa a sacola do servidor, que precisa ser a mesma que o cliente conferiu. */
/** Dinheiro é comparado em centavos inteiros, sem tolerância. */
const toCents = (value: number) => Math.round(value * 100);

function assertSameItems(
  expected: {
    productId: string;
    variantId?: string | null;
    quantity: number;
    channel?: SalesChannel;
  }[],
  actual: {
    productId: string;
    variantId: string | null;
    quantity: number;
    channel?: SalesChannel;
  }[],
) {
  const summary = (items: typeof expected) => {
    const totals = new Map<string, number>();
    for (const item of items) {
      const key = `${item.productId}:${item.variantId ?? ''}:${item.channel ?? 'RETAIL'}`;
      totals.set(key, (totals.get(key) ?? 0) + item.quantity);
    }
    return [...totals]
      .map(([key, quantity]) => `${key}x${quantity}`)
      .sort()
      .join('|');
  };

  if (summary(expected) !== summary(actual)) {
    throw new ConflictException(CART_CHANGED_MESSAGE);
  }
}

@Injectable()
export class OrdersService {
  constructor(private readonly prisma: PrismaService) {}

  private async findCheckout(checkoutKey: string) {
    return this.prisma.order.findUnique({
      where: { checkoutKey },
      include: orderDetails,
    });
  }

  private assertCheckoutOwner(order: { customerId: string }, customerId: string) {
    if (order.customerId !== customerId) {
      throw new ForbiddenException('checkoutKey belongs to another customer');
    }
  }

  private async reserveCoupon(tx: Prisma.TransactionClient, code: string, subtotal: number) {
    const normalizedCode = code.trim().toUpperCase();
    const coupon = await tx.coupon.findUnique({ where: { code: normalizedCode } });

    if (!coupon) {
      throw new BadRequestException('Cupom inválido');
    }

    const now = new Date();

    const affected = await tx.$executeRaw(
      Prisma.sql`UPDATE "Coupon"
        SET "reserved" = "reserved" + 1
        WHERE "id" = ${coupon.id}
          AND "active" = true
          AND "expiresAt" > ${now}
          AND "used" + "reserved" < "maxUses"`,
    );

    if (affected !== 1) {
      throw new BadRequestException('Cupom indisponível ou esgotado');
    }

    return {
      id: coupon.id,
      code: normalizedCode,
      discount: Math.min(subtotal, Number((subtotal * (coupon.discount / 100)).toFixed(2))),
    };
  }

  /** Devolve, por linha da sacola, quantas unidades saíram do estoque livre. */
  private async reserveStock(
    tx: Prisma.TransactionClient,
    items: Array<{
      id?: string;
      productId: string;
      variantId: string | null;
      quantity: number;
      product: { name: string; variants: Array<{ id: string }> };
      variant: { id: string; productId: string; size: string } | null;
    }>,
    backorder = false,
  ) {
    const variantProductIds = new Set<string>();
    const allocations = new Map<string, number>();

    const orderedItems = [...items].sort((left, right) =>
      `${left.productId}:${left.variantId ?? ''}`.localeCompare(
        `${right.productId}:${right.variantId ?? ''}`,
      ),
    );

    const productsWithVariants = [
      ...new Set(
        orderedItems
          .filter((item) => backorder || item.product.variants.length > 0)
          .map((item) => item.productId),
      ),
    ].sort();

    /**
     * Serializa reservas concorrentes que envolvem variantes do mesmo produto.
     *
     * Product.stock continua representando o estoque físico agregado.
     * Product.reservedStock representa o total reservado entre as variantes.
     */
    if (productsWithVariants.length) {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id"
          FROM "Product"
          WHERE "id" IN (${Prisma.join(productsWithVariants)})
          ORDER BY "id"
          FOR UPDATE`,
      );
    }

    for (const item of orderedItems) {
      // Sob encomenda reserva só o que existe; o restante fica para o fornecedor.
      const wanted = backorder ? await this.freeUnits(tx, item, item.quantity) : item.quantity;
      allocations.set(item.id ?? '', wanted);

      if (item.product.variants.length) {
        if (!item.variantId || !item.variant || item.variant.productId !== item.productId) {
          throw new BadRequestException(`Variação inválida para "${item.product.name}"`);
        }

        /**
         * Reserva atômica da variante.
         *
         * O estoque físico NÃO é diminuído no checkout.
         * Apenas reservedStock aumenta se ainda houver disponibilidade.
         */
        const affected =
          wanted === 0
            ? 1
            : await tx.$executeRaw(
                Prisma.sql`UPDATE "ProductVariant"
                  SET "reservedStock" = "reservedStock" + ${wanted}
                  WHERE "id" = ${item.variantId}
                    AND "productId" = ${item.productId}
                    AND ("stock" - "reservedStock") >= ${wanted}`,
              );

        if (affected !== 1) {
          throw new BadRequestException(`Estoque insuficiente para tamanho ${item.variant.size}`);
        }

        variantProductIds.add(item.productId);
      } else {
        /**
         * Produto sem variantes.
         *
         * Mesma proteção atômica:
         * estoque físico - estoque reservado precisa comportar a nova reserva.
         */
        const affected =
          wanted === 0
            ? 1
            : await tx.$executeRaw(
                Prisma.sql`UPDATE "Product"
                  SET "reservedStock" = "reservedStock" + ${wanted}
                  WHERE "id" = ${item.productId}
                    AND ("stock" - "reservedStock") >= ${wanted}`,
              );

        if (affected !== 1) {
          throw new BadRequestException(`Produto "${item.product.name}" sem estoque suficiente`);
        }
      }
    }

    /**
     * Mantém Product.reservedStock sincronizado com a soma das reservas
     * das variantes.
     *
     * Product.stock NÃO é alterado aqui.
     */
    for (const productId of variantProductIds) {
      const aggregate = await tx.productVariant.aggregate({
        where: { productId },
        _sum: { reservedStock: true },
      });

      await tx.product.update({
        where: { id: productId },
        data: {
          reservedStock: aggregate._sum.reservedStock ?? 0,
        },
      });
    }

    return allocations;
  }

  private async freeUnits(
    tx: Prisma.TransactionClient,
    item: { productId: string; variantId: string | null; product: { variants: unknown[] } },
    wanted: number,
  ) {
    const source = item.product.variants.length
      ? await tx.productVariant.findUnique({ where: { id: item.variantId ?? '' } })
      : await tx.product.findUnique({ where: { id: item.productId } });
    if (!source) return wanted; // A atualização condicional recusa a variação inválida.
    return Math.min(wanted, Math.max(0, source.stock - source.reservedStock));
  }

  private async removeReservedCartSnapshot(
    tx: Prisma.TransactionClient,
    items: Array<{ id: string; customerId: string; quantity: number }>,
  ) {
    for (const item of items) {
      const reduced = await tx.cartItem.updateMany({
        where: {
          id: item.id,
          customerId: item.customerId,
          quantity: { gt: item.quantity },
        },
        data: {
          quantity: { decrement: item.quantity },
        },
      });

      if (reduced.count === 0) {
        await tx.cartItem.deleteMany({
          where: {
            id: item.id,
            customerId: item.customerId,
            quantity: item.quantity,
          },
        });
      }
    }
  }

  async createOrder(data: CreateOrderDto, authenticatedCustomerId: string) {
    if (data.customerId !== authenticatedCustomerId) {
      throw new ForbiddenException('Customer ownership mismatch');
    }

    const existing = await this.findCheckout(data.checkoutKey);

    if (existing) {
      this.assertCheckoutOwner(existing, authenticatedCustomerId);
      return this.present(existing);
    }

    if (paymentDrainMode()) {
      throw new ServiceUnavailableException(
        'A loja está em manutenção e não está abrindo novos pedidos. Tente novamente em instantes.',
      );
    }

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        // Impede que o endereço seja editado ou apagado enquanto o pedido nasce.
        await tx.$queryRaw(
          Prisma.sql`SELECT "id" FROM "Address" WHERE "id" = ${data.addressId} FOR SHARE`,
        );

        const address = await tx.address.findFirst({
          where: {
            id: data.addressId,
            customerId: authenticatedCustomerId,
          },
        });

        if (!address || isArchivedAddress(address.name ?? '')) {
          throw new BadRequestException('Endereço inválido para este cliente');
        }

        // Frete recalculado pelo CEP do endereço escolhido, antes de qualquer reserva.
        const shipping = matchShippingQuote(await quoteShipping(tx, address.zipCode), data);
        const shippingPrice = shipping.price;

        const cartItems = await tx.cartItem.findMany({
          where: {
            customerId: authenticatedCustomerId,
          },
          include: {
            product: {
              include: {
                variants: true,
              },
            },
            variant: true,
          },
        });

        if (!cartItems.length) {
          throw new BadRequestException(
            'Seu carrinho está vazio. Se você já finalizou o pedido, acesse Minha conta > Pedidos.',
          );
        }

        if (data.expectedItems) {
          assertSameItems(data.expectedItems, cartItems);
        }

        const rules = await commerceRules(tx);
        const changed = (expected: number | undefined, current: number) =>
          expected !== undefined && expected !== current;
        if (
          changed(data.expectedPreparationMinDays, rules.preparationMinDays) ||
          changed(data.expectedPreparationMaxDays, rules.preparationMaxDays)
        ) {
          throw new ConflictException(
            'O prazo de preparação mudou. Confira o novo prazo antes de finalizar.',
          );
        }
        const lines = cartItems.map((item) => {
          if (item.product.active === false || item.variant?.active === false) {
            throw new BadRequestException(
              `"${item.product.name}" não está mais disponível. Remova-o da sacola.`,
            );
          }
          const channel = item.channel ?? 'RETAIL';
          const retail = retailUnitCents(item.product, item.variant);
          let unit = retail;
          if (channel === 'WHOLESALE') {
            const wholesale = wholesaleUnitCents(rules, item.product, item.variant);
            if (wholesale === null) {
              throw new ConflictException(
                `"${item.product.name}" não está disponível no atacado. Confira sua sacola.`,
              );
            }
            unit = wholesale;
          }
          return { item, channel, unit, discount: retail - unit };
        });

        const pieces = lines
          .filter((line) => line.channel === 'WHOLESALE')
          .reduce((sum, line) => sum + line.item.quantity, 0);
        if (pieces > 0 && pieces < rules.wholesaleMinPieces) {
          throw new BadRequestException(
            `O atacado exige pelo menos ${rules.wholesaleMinPieces} peças. Você tem ${pieces}.`,
          );
        }

        const centsOf = (list: typeof lines) =>
          list.reduce((sum, line) => sum + line.unit * line.item.quantity, 0);
        const subtotalCents = centsOf(lines);
        const subtotal = fromCents(subtotalCents);

        if (subtotal <= 0) {
          throw new BadRequestException('Subtotal inválido');
        }

        const allocations = await this.reserveStock(tx, cartItems, rules.enabled);

        // Cupom vale somente para as peças de varejo.
        const retailCents = centsOf(lines.filter((line) => line.channel === 'RETAIL'));
        if (data.couponCode && retailCents === 0) {
          throw new BadRequestException('Cupons valem somente para peças de varejo.');
        }
        const coupon = data.couponCode
          ? await this.reserveCoupon(tx, data.couponCode, fromCents(retailCents))
          : null;

        const discount = coupon?.discount ?? 0;

        const discountedSubtotal = Math.max(0, Number((subtotal - discount).toFixed(2)));

        const total = Number((discountedSubtotal + shippingPrice).toFixed(2));

        // Preço ou desconto diferentes do que estava na tela: nada é criado.
        if (data.expectedTotal !== undefined && toCents(total) !== toCents(data.expectedTotal)) {
          throw new ConflictException(CART_CHANGED_MESSAGE);
        }

        const channels = new Set(lines.map((line) => line.channel));
        const order = await tx.order.create({
          data: {
            checkoutKey: data.checkoutKey,
            reservationStatus: ReservationStatus.RESERVED,
            reservationExpiresAt: new Date(Date.now() + orderReservationMs()),
            customerId: authenticatedCustomerId,
            addressId: data.addressId,
            subtotal: discountedSubtotal,
            shippingPrice,
            total,
            couponId: coupon?.id ?? null,
            couponCode: coupon?.code ?? null,
            discount,
            shippingMethod: shipping.method,
            shippingName: shipping.name,
            shippingDeadline: shipping.deadline,
            status: 'pending',
            channel: channels.size > 1 ? 'MIXED' : lines[0].channel,
            preparationMinDays: rules.preparationMinDays,
            preparationMaxDays: rules.preparationMaxDays,
          },
        });

        await tx.orderItem.createMany({
          data: lines.map(({ item, channel, unit, discount: unitDiscount }) => ({
            orderId: order.id,
            productId: item.productId,
            variantId: item.variantId,
            size: item.size,
            quantity: item.quantity,
            price: fromCents(unit),
            channel,
            discountCents: unitDiscount,
            allocatedQuantity: allocations.get(item.id) ?? item.quantity,
          })),
        });

        await this.removeReservedCartSnapshot(tx, cartItems);

        return tx.order.findUniqueOrThrow({
          where: {
            id: order.id,
          },
          include: orderDetails,
        });
      });
      return await this.present(created);
    } catch (error: unknown) {
      if ((error as { code?: string }).code !== 'P2002') {
        throw error;
      }

      const winner = await this.findCheckout(data.checkoutKey);

      if (!winner) {
        throw error;
      }

      this.assertCheckoutOwner(winner, authenticatedCustomerId);

      return this.present(winner);
    }
  }

  private async present<O extends Parameters<typeof publicOrder>[1]>(order: O) {
    return publicOrder(await commerceRules(this.prisma), order);
  }

  async getOrders(customerId: string, authenticatedCustomerId: string) {
    if (customerId !== authenticatedCustomerId) {
      throw new ForbiddenException('Customer ownership mismatch');
    }

    const rules = await commerceRules(this.prisma);
    const orders = await this.prisma.order.findMany({
      where: {
        customerId: authenticatedCustomerId,
      },
      include: orderDetails,
      orderBy: {
        createdAt: 'desc',
      },
    });
    return orders.map((order) => publicOrder(rules, order));
  }

  async getOrder(id: string, authenticatedCustomerId: string) {
    const order = await this.prisma.order.findFirst({
      where: {
        id,
        customerId: authenticatedCustomerId,
      },
      include: orderDetails,
    });

    if (!order) {
      throw new NotFoundException('Pedido não encontrado');
    }

    return this.present(order);
  }
}
