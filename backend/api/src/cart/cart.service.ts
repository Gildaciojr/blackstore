import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ProductSize, ProductVariant, type SalesChannel } from '@prisma/client';
import {
  commerceRules,
  fromCents,
  MAX_LINE_QUANTITY,
  publicProduct,
  publicVariant,
  retailUnitCents,
  wholesaleUnitCents,
  type CommerceRules,
} from '../commerce/commerce';
import { PrismaService } from '../prisma/prisma.service';
import { AddBatchDto, AddToCartDto } from './dto/add-to-cart.dto';
import { UpdateCartDto } from './dto/update-cart.dto';

@Injectable()
export class CartService {
  constructor(private prisma: PrismaService) {}

  private getAvailableStock(stock: number, reservedStock: number) {
    return stock - reservedStock;
  }

  private async getProductWithVariants(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        variants: true,
        medias: true,
        category: true,
      },
    });

    if (!product) {
      throw new NotFoundException('Produto não encontrado');
    }

    return product;
  }

  /** Linha da sacola como a loja a recebe: preço do canal e nenhuma quantidade de estoque. */
  private present<
    I extends {
      channel?: SalesChannel;
      product: Parameters<typeof publicProduct>[1];
      variant: ProductVariant | null;
    },
  >(rules: CommerceRules, item: I) {
    const retail = retailUnitCents(item.product, item.variant);
    const wholesale = wholesaleUnitCents(rules, item.product, item.variant);
    const unit = item.channel === 'WHOLESALE' && wholesale !== null ? wholesale : retail;
    return {
      ...item,
      product: { ...publicProduct(rules, item.product), price: fromCents(unit) },
      variant: item.variant ? publicVariant(rules, item.product, item.variant) : null,
      unitPrice: fromCents(unit),
      retailPrice: fromCents(retail),
      /** Peça de atacado que deixou de ser vendida assim: o cliente precisa decidir. */
      wholesaleUnavailable: item.channel === 'WHOLESALE' && wholesale === null,
    };
  }

  private resolveVariantBySize(variants: ProductVariant[], size?: ProductSize, variantId?: string) {
    if (!variants.length) {
      return null;
    }

    if (variantId) {
      const variantById = variants.find((item) => item.id === variantId);

      if (!variantById) {
        throw new BadRequestException('Variação do produto não encontrada');
      }

      if (size && variantById.size !== size) {
        throw new BadRequestException('variantId e size não correspondem entre si');
      }

      return variantById;
    }

    if (!size) {
      throw new BadRequestException('Tamanho obrigatório para este produto');
    }

    const variantBySize = variants.find((item) => item.size === size);

    if (!variantBySize) {
      throw new BadRequestException(`Tamanho ${size} indisponível para este produto`);
    }

    return variantBySize;
  }

  private readonly lineInclude = {
    product: { include: { medias: true, category: true, variants: true } },
    variant: true,
  } satisfies Prisma.CartItemInclude;

  /** Um envio por vez para cada cliente, para duas requisições não criarem duas linhas. */
  private lockCustomer(tx: Prisma.TransactionClient, customerId: string) {
    return tx.$queryRaw(
      Prisma.sql`SELECT "id" FROM "Customer" WHERE "id" = ${customerId} FOR NO KEY UPDATE`,
    );
  }

  private async addLine(tx: Prisma.TransactionClient, rules: CommerceRules, data: AddToCartDto) {
    const product = await this.getProductWithVariants(data.productId);
    const channel = data.channel ?? 'RETAIL';

    if (product.active === false) {
      throw new BadRequestException('Este produto não está mais disponível.');
    }
    if (!product.variants.length && (data.size || data.variantId)) {
      throw new BadRequestException('Este produto não possui variações de tamanho');
    }

    const selectedVariant = this.resolveVariantBySize(product.variants, data.size, data.variantId);
    if (selectedVariant?.active === false) {
      throw new BadRequestException(
        `Tamanho ${selectedVariant.size} indisponível para este produto`,
      );
    }
    if (channel === 'WHOLESALE' && wholesaleUnitCents(rules, product, selectedVariant) === null) {
      throw new BadRequestException('Este produto não está disponível no atacado.');
    }

    const size = selectedVariant?.size ?? null;
    const variantId = selectedVariant?.id ?? null;

    const existing = await tx.cartItem.findFirst({
      where: {
        customerId: data.customerId,
        productId: data.productId,
        variantId,
        size,
        channel,
      },
    });

    const nextQuantity =
      data.targetQuantity !== undefined
        ? Math.max(existing?.quantity ?? 0, data.targetQuantity)
        : (existing?.quantity ?? 0) + data.quantity;

    if (nextQuantity > MAX_LINE_QUANTITY) {
      throw new BadRequestException(`O limite é de ${MAX_LINE_QUANTITY} peças por tamanho.`);
    }

    // Envio repetido: a sacola já está como o cliente pediu.
    if (existing && existing.quantity === nextQuantity) {
      return tx.cartItem.findUniqueOrThrow({
        where: { id: existing.id },
        include: this.lineInclude,
      });
    }

    this.assertStock(rules, product, selectedVariant, nextQuantity);

    if (existing) {
      return tx.cartItem.update({
        where: { id: existing.id },
        data: { quantity: nextQuantity },
        include: this.lineInclude,
      });
    }

    return tx.cartItem.create({
      data: {
        customerId: data.customerId,
        productId: data.productId,
        quantity: nextQuantity,
        size,
        variantId,
        channel,
      },
      include: this.lineInclude,
    });
  }

  /** Com a venda sob encomenda ligada, o estoque físico não limita a sacola. */
  private assertStock(
    rules: CommerceRules,
    product: { stock: number; reservedStock: number },
    variant: ProductVariant | null,
    quantity: number,
  ) {
    if (rules.enabled) return;
    const source = variant ?? product;
    if (this.getAvailableStock(source.stock, source.reservedStock) < quantity) {
      throw new BadRequestException(
        variant
          ? `Estoque insuficiente para o tamanho ${variant.size}`
          : 'Produto sem estoque suficiente',
      );
    }
  }

  async addToCart(data: AddToCartDto) {
    const rules = await commerceRules(this.prisma);
    const line = await this.prisma.$transaction(async (tx) => {
      await this.lockCustomer(tx, data.customerId);
      return this.addLine(tx, rules, data);
    });
    return this.present(rules, line);
  }

  async addBatch(data: AddBatchDto) {
    const sizes = new Set(data.items.map((item) => item.variantId ?? ''));
    if (sizes.size !== data.items.length) {
      throw new BadRequestException('O mesmo tamanho foi enviado duas vezes.');
    }
    const rules = await commerceRules(this.prisma);
    const lines = await this.prisma.$transaction(async (tx) => {
      await this.lockCustomer(tx, data.customerId);
      const recorded = await tx.cartOperation.createMany({
        data: [{ id: data.operationId, customerId: data.customerId }],
        skipDuplicates: true,
      });
      // Reenvio do mesmo pedido: a sacola já recebeu estas peças.
      if (recorded.count === 0) {
        return tx.cartItem.findMany({
          where: {
            customerId: data.customerId,
            productId: data.productId,
            channel: data.channel,
          },
          include: this.lineInclude,
        });
      }
      await tx.cartOperation.deleteMany({
        where: {
          customerId: data.customerId,
          createdAt: { lt: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
        },
      });
      const saved: Awaited<ReturnType<CartService['addLine']>>[] = [];
      for (const item of data.items) {
        saved.push(
          await this.addLine(tx, rules, {
            customerId: data.customerId,
            productId: data.productId,
            channel: data.channel,
            ...item,
          }),
        );
      }
      return saved;
    });
    return lines.map((line) => this.present(rules, line));
  }

  /** Tudo ou nada: nenhuma peça é descartada para caber no limite por linha. */
  async convertToRetail(customerId: string, expectedRetailCents?: number) {
    const rules = await commerceRules(this.prisma);
    await this.prisma.$transaction(async (tx) => {
      await this.lockCustomer(tx, customerId);
      const all = await tx.cartItem.findMany({
        where: { customerId },
        include: { product: true, variant: true },
      });
      const lines = all.filter((line) => line.channel === 'WHOLESALE');
      const plan = lines.map((line) => {
        const retail = all.find(
          (other) =>
            other.channel === 'RETAIL' &&
            other.productId === line.productId &&
            other.variantId === line.variantId &&
            other.size === line.size,
        );
        const quantity = line.quantity + (retail?.quantity ?? 0);
        if (quantity > MAX_LINE_QUANTITY) {
          const size = line.size ? `, tamanho ${line.size}` : '';
          throw new BadRequestException(
            `${line.product.name}${size} somaria ${quantity} peças no varejo, acima do limite de ` +
              `${MAX_LINE_QUANTITY}. Reduza a quantidade antes de converter. Nada foi alterado.`,
          );
        }
        if (retail) this.assertStock(rules, line.product, line.variant, quantity);
        return { line, retail, quantity };
      });
      const value = lines.reduce(
        (sum, line) => sum + retailUnitCents(line.product, line.variant) * line.quantity,
        0,
      );
      if (expectedRetailCents !== undefined && lines.length && value !== expectedRetailCents) {
        throw new ConflictException(
          'Os preços de varejo mudaram. Confira o novo total antes de confirmar.',
        );
      }
      for (const { line, retail, quantity } of plan) {
        if (retail) {
          await tx.cartItem.update({ where: { id: retail.id }, data: { quantity } });
          await tx.cartItem.delete({ where: { id: line.id } });
        } else {
          await tx.cartItem.update({ where: { id: line.id }, data: { channel: 'RETAIL' } });
        }
      }
    });
    return this.getCart(customerId);
  }

  async getCart(customerId: string) {
    const rules = await commerceRules(this.prisma);
    const lines = await this.prisma.cartItem.findMany({
      where: { customerId },
      include: {
        product: {
          include: {
            medias: true,
            category: true,
            variants: true,
          },
        },
        variant: true,
      },
    });
    return lines.map((line) => this.present(rules, line));
  }

  async updateQuantity(data: UpdateCartDto, authenticatedCustomerId: string) {
    const cartItem = await this.prisma.cartItem.findUnique({
      where: { id: data.cartItemId },
      include: {
        product: true,
        variant: true,
      },
    });

    if (!cartItem) {
      throw new NotFoundException('Item do carrinho não encontrado');
    }

    if (cartItem.customerId !== authenticatedCustomerId) {
      throw new ForbiddenException('Cart item does not belong to authenticated customer');
    }

    const rules = await commerceRules(this.prisma);
    this.assertStock(rules, cartItem.product, cartItem.variant, data.quantity);

    // Mesma fila das adições: uma alteração não sobrescreve a outra no meio.
    const updated = await this.prisma.$transaction(async (tx) => {
      await this.lockCustomer(tx, authenticatedCustomerId);
      return tx.cartItem.update({
        where: { id: data.cartItemId },
        data: {
          quantity: data.quantity,
        },
        include: this.lineInclude,
      });
    });
    return this.present(rules, updated);
  }

  async removeItem(id: string, authenticatedCustomerId: string) {
    const cartItem = await this.prisma.cartItem.findUnique({
      where: { id },
    });

    if (!cartItem) {
      throw new NotFoundException('Item do carrinho não encontrado');
    }

    if (cartItem.customerId !== authenticatedCustomerId) {
      throw new ForbiddenException('Cart item does not belong to authenticated customer');
    }

    return this.prisma.cartItem.delete({
      where: { id },
    });
  }

  async clearCart(customerId: string) {
    return this.prisma.cartItem.deleteMany({
      where: { customerId },
    });
  }
}
