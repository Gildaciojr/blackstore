import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Prisma, ProductSize } from '@prisma/client';
import { pendingQuantity, toCents } from '../commerce/commerce';

import { PrismaService } from '../prisma/prisma.service';

import { CreateAdminProductDto, type VariantSettingDto } from './dto/create-admin-product.dto';
import { UpdateAdminProductDto } from './dto/update-admin-product.dto';

import { AdminJwtGuard } from './guards/admin-jwt.guard';

function generateSlug(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w-]+/g, '')
    .replace(/--+/g, '-');
}

@Controller('admin/products')
@UseGuards(AdminJwtGuard)
export class AdminProductsController {
  constructor(private prisma: PrismaService) {}

  private async getUniqueSlug(baseSlug: string, ignoreId?: string) {
    let slug = generateSlug(baseSlug);
    let counter = 1;

    while (true) {
      const existing = await this.prisma.product.findFirst({
        where: ignoreId ? { slug, id: { not: ignoreId } } : { slug },
      });

      if (!existing) {
        return slug;
      }

      slug = `${generateSlug(baseSlug)}-${counter}`;
      counter++;
    }
  }

  private validateVariants(variants?: Array<{ size: string }>) {
    if (!variants || variants.length === 0) {
      return;
    }

    const sizes = variants.map((variant) => variant.size);
    const uniqueSizes = new Set(sizes);

    if (sizes.length !== uniqueSizes.size) {
      throw new BadRequestException('Não é permitido repetir tamanhos nas variantes');
    }
  }

  /**
   * Leitura administrativa: estoque físico e reservado, sem o desconto de
   * reservas aplicado à rota pública /products.
   */
  @Get()
  findAll() {
    return this.prisma.product.findMany({
      include: {
        category: true,
        medias: true,
        variants: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  /**
   * Decide se o estoque físico deve ser gravado. Pedir o valor atual não é uma
   * alteração. Qualquer outro valor só é aceito quando o cliente informa o
   * estoque que leu e ele ainda é o atual.
   */
  private changesStock(
    label: string,
    requested: number,
    expected: number | undefined,
    current: number,
    reserved: number,
  ) {
    // O painel devolveu o que leu: não houve intenção de alterar.
    if (expected !== undefined && requested === expected) {
      return false;
    }

    if (expected === undefined) {
      if (requested === current) {
        return false;
      }

      throw new ConflictException(
        `Não é possível alterar o estoque ${label} sem informar o valor lido antes da edição. Atualize a página do painel e abra o produto novamente.`,
      );
    }

    if (expected !== current) {
      throw this.staleStock(label, current);
    }

    if (requested < reserved) {
      throw new BadRequestException(
        `O estoque ${label} não pode ser menor que as ${reserved} unidade(s) reservada(s)`,
      );
    }

    return requested !== current;
  }

  private staleStock(label: string, current: number) {
    return new ConflictException(
      `O estoque ${label} mudou enquanto o produto era editado (agora: ${current}). Abra o produto novamente.`,
    );
  }

  private requireIntent(removedVariants: unknown[] | undefined) {
    if (removedVariants === undefined) {
      throw new ConflictException(
        'Esta versão do painel não pode alterar o estoque por tamanho. Atualize a página e abra o produto novamente.',
      );
    }
  }

  @Post()
  async create(@Body() dto: CreateAdminProductDto) {
    if (!dto.name?.trim()) {
      throw new BadRequestException('Nome obrigatório');
    }

    if (!dto.categoryId) {
      throw new BadRequestException('Categoria obrigatória');
    }

    if (!dto.image) {
      throw new BadRequestException('Imagem obrigatória');
    }

    this.validateVariants(dto.variants);

    const slug = await this.getUniqueSlug(dto.slug || dto.name);

    const {
      medias,
      variants,
      stock: requestedStock,
      variantSettings,
      singleSize,
      expectedPrice,
      expectedOldPrice,
      expectedActive,
      expectedWholesaleEnabled,
      ...productData
    } = dto;
    void expectedPrice;
    void expectedOldPrice;
    void expectedActive;
    void expectedWholesaleEnabled;

    const hasVariants = Boolean(variants?.length);

    // Roupa nasce com a grade completa; tamanho único precisa ser declarado.
    if (!hasVariants && !singleSize) {
      throw new BadRequestException(
        'Informe a grade de tamanhos ou marque o produto como tamanho único (acessório).',
      );
    }

    const physicalStock = hasVariants
      ? variants!.reduce((sum, variant) => sum + variant.stock, 0)
      : requestedStock;

    const created = await this.prisma.product.create({
      data: {
        ...productData,
        name: dto.name.trim(),
        slug,
        stock: physicalStock,

        medias:
          medias && medias.length > 0
            ? {
                create: medias.map((url) => ({
                  url,
                  type: 'image',
                })),
              }
            : undefined,

        variants: hasVariants
          ? {
              create: variants!.map((variant) => ({
                size: variant.size,
                stock: variant.stock,
              })),
            }
          : undefined,
      },
      include: {
        medias: true,
        variants: true,
        category: true,
      },
    });

    if (!hasVariants) return created;

    await this.completeGrid(this.prisma, created.id);
    await this.applyVariantSettings(this.prisma, created.id, variantSettings);

    return this.prisma.product.findUniqueOrThrow({
      where: { id: created.id },
      include: { medias: true, variants: true, category: true },
    });
  }

  /** Grade PP a GG completa: o que não tem estoque é vendido sob encomenda. */
  private async completeGrid(client: Prisma.TransactionClient | PrismaService, productId: string) {
    await client.productVariant.createMany({
      data: Object.values(ProductSize).map((size) => ({
        productId,
        size,
        stock: 0,
        onDemand: true,
      })),
      skipDuplicates: true,
    });
  }

  /**
   * Valor a gravar. Devolver o que foi lido não é alteração, e uma tela antiga não
   * sobrescreve o que mudou depois que ela foi aberta.
   */
  private edited<T>(
    label: string,
    requested: T | undefined,
    expected: T | undefined,
    current: T,
  ): T | undefined {
    if (requested === undefined || expected === undefined) return requested;
    if (requested === expected) return undefined;
    if (current !== expected && current !== requested) {
      throw new ConflictException(
        `${label} mudou enquanto o produto era editado. Abra o produto novamente.`,
      );
    }
    return requested;
  }

  private async applyVariantSettings(
    client: Prisma.TransactionClient | PrismaService,
    productId: string,
    settings: VariantSettingDto[] | undefined,
  ) {
    for (const setting of settings ?? []) {
      const variant = await client.productVariant.findFirst({
        where: { productId, size: setting.size },
      });
      if (!variant) continue;
      const price = this.edited(
        `O preço do tamanho ${setting.size}`,
        setting.price,
        setting.expectedPrice,
        variant.priceCents === null ? null : variant.priceCents / 100,
      );
      const active = this.edited(
        `A situação do tamanho ${setting.size}`,
        setting.active,
        setting.expectedActive,
        variant.active,
      );
      await client.productVariant.update({
        where: { id: variant.id },
        data: {
          priceCents: price === undefined ? undefined : price === null ? null : toCents(price),
          active,
        },
      });
    }
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateAdminProductDto) {
    const existingForSlug = await this.prisma.product.findUnique({
      where: { id },
      select: {
        id: true,
        slug: true,
      },
    });

    if (!existingForSlug) {
      throw new BadRequestException('Produto não encontrado');
    }

    this.validateVariants(dto.variants);
    this.validateVariants(dto.removedVariants);

    const slug = await this.getUniqueSlug(dto.slug || dto.name || existingForSlug.slug, id);

    return this.prisma.$transaction(async (tx) => {
      /**
       * O checkout também serializa reservas através do Product.
       *
       * Esse lock impede uma edição administrativa de estoque de correr
       * simultaneamente com uma nova reserva do mesmo produto.
       */
      await tx.$queryRaw(
        Prisma.sql`SELECT "id"
          FROM "Product"
          WHERE "id" = ${id}
          FOR UPDATE`,
      );

      const current = await tx.product.findUnique({
        where: { id },
        include: {
          medias: true,
          variants: true,
        },
      });

      if (!current) {
        throw new BadRequestException('Produto não encontrado');
      }

      const {
        name,
        description,
        price,
        oldPrice,
        image,
        stock: requestedStock,
        categoryId,
        medias,
        variants,
        expectedStock,
        removedVariants,
        active,
        wholesaleEnabled,
        variantSettings,
        expectedPrice,
        expectedOldPrice,
        expectedActive,
        expectedWholesaleEnabled,
      } = dto;

      const nextPrice = this.edited('O preço', price, expectedPrice, current.price);
      const nextOldPrice = this.edited<number | null>(
        'O preço anterior',
        oldPrice,
        expectedOldPrice,
        current.oldPrice,
      );
      const nextActive = this.edited(
        'A situação do produto',
        active,
        expectedActive,
        current.active,
      );
      const nextWholesale = this.edited(
        'A participação no atacado',
        wholesaleEnabled,
        expectedWholesaleEnabled,
        current.wholesaleEnabled,
      );

      const variantsProvided = variants !== undefined;

      /**
       * undefined = o estoque não mudou e não é gravado. reservedStock nunca é
       * escrito aqui: pertence ao checkout e ao ciclo de pagamento.
       */
      let nextPhysicalStock: number | undefined;

      const removedBySize = new Map(
        (removedVariants ?? []).map((variant) => [variant.size, variant.expectedStock]),
      );

      if (removedBySize.size > 0) {
        if (!variants) {
          throw new BadRequestException('A remoção de tamanhos exige o campo variants');
        }

        if (variants.some((variant) => removedBySize.has(variant.size))) {
          throw new BadRequestException(
            'Um tamanho não pode ser alterado e removido ao mesmo tempo',
          );
        }

        for (const size of removedBySize.keys()) {
          if (!current.variants.some((variant) => variant.size === size)) {
            throw new ConflictException(
              `O tamanho ${size} não existe neste produto. Abra o produto novamente.`,
            );
          }
        }
      }

      if (variantsProvided && (current.variants.length > 0 || (variants ?? []).length > 0)) {
        const incomingVariants = variants ?? [];

        /**
         * Um produto que já possui variantes não pode simplesmente deixar
         * de possuí-las.
         *
         * Os IDs das variantes podem fazer parte do histórico de pedidos e
         * de carrinhos. Removê-los fisicamente quebraria essas referências.
         */
        if (current.variants.length > 0 && incomingVariants.length === 0) {
          throw new BadRequestException(
            'Não é possível remover todas as variações de um produto existente',
          );
        }

        /**
         * Conversão de produto sem variantes para produto com variantes.
         */
        if (current.variants.length === 0 && incomingVariants.length > 0) {
          if (current.reservedStock > 0) {
            throw new BadRequestException(
              'Não é possível criar variações enquanto existem unidades reservadas',
            );
          }

          const cartItems = await tx.cartItem.count({
            where: {
              productId: id,
            },
          });

          if (cartItems > 0) {
            throw new BadRequestException(
              'Não é possível criar variações enquanto o produto está presente em carrinhos',
            );
          }

          // Um pedido aberto sem tamanho ficaria sem como ser separado.
          const sold = await tx.orderItem.findMany({
            where: {
              productId: id,
              variantId: null,
              order: { reservationStatus: { in: ['RESERVED', 'COMMITTED'] } },
            },
            include: { order: { select: { reservationStatus: true } } },
          });
          if (
            sold.some(
              (item) => item.order.reservationStatus === 'RESERVED' || pendingQuantity(item) > 0,
            )
          ) {
            throw new BadRequestException(
              'Não é possível criar variações enquanto há pedidos deste produto em aberto ou pendentes',
            );
          }

          // Criar variações substitui o estoque do produto: exige a leitura atual.
          if (expectedStock === undefined) {
            throw new ConflictException(
              'Para criar variações, informe o estoque lido antes da edição. Atualize a página do painel e abra o produto novamente.',
            );
          }

          if (expectedStock !== current.stock) {
            throw this.staleStock('do produto', current.stock);
          }

          await tx.productVariant.createMany({
            data: incomingVariants.map((variant) => ({
              productId: id,
              size: variant.size,
              stock: variant.stock,
            })),
          });

          nextPhysicalStock = incomingVariants.reduce((sum, variant) => sum + variant.stock, 0);
        } else if (current.variants.length > 0) {
          // Leitura feita quando o produto ainda não tinha variações.
          if (expectedStock !== undefined) {
            throw new ConflictException(
              'As variações deste produto mudaram enquanto ele era editado. Abra o produto novamente.',
            );
          }

          /**
           * Produto já possui variantes.
           *
           * Preservamos os IDs existentes e atualizamos por tamanho.
           */
          const incomingBySize = new Map(
            incomingVariants.map((variant) => [variant.size, variant]),
          );

          const currentBySize = new Map(current.variants.map((variant) => [variant.size, variant]));

          let variantsChanged = false;

          for (const currentVariant of current.variants) {
            const incoming = incomingBySize.get(currentVariant.size);
            const label = `do tamanho ${currentVariant.size}`;

            if (incoming === undefined) {
              const expected = removedBySize.get(currentVariant.size);

              /**
               * Ausente sem remoção declarada: não modificado. Pode ter sido
               * cadastrado por outro administrador depois desta leitura.
               */
              if (expected === undefined) {
                // Clientes antigos removiam omitindo o tamanho: recusar em vez de ignorar.
                if (removedVariants === undefined && currentVariant.stock > 0) {
                  this.requireIntent(removedVariants);
                }

                continue;
              }

              /**
               * Remoção intencional. Não apagamos a linha: zeramos o estoque
               * para preservar referências históricas.
               */
              if (expected !== currentVariant.stock) {
                throw this.staleStock(label, currentVariant.stock);
              }

              if (currentVariant.reservedStock > 0) {
                throw new BadRequestException(
                  `Não é possível remover o tamanho ${currentVariant.size} enquanto existem ${currentVariant.reservedStock} unidade(s) reservada(s)`,
                );
              }

              if (currentVariant.stock === 0) {
                continue;
              }

              await tx.productVariant.update({
                where: {
                  id: currentVariant.id,
                },
                data: {
                  stock: 0,
                },
              });
              variantsChanged = true;

              continue;
            }

            if (
              !this.changesStock(
                label,
                incoming.stock,
                incoming.expectedStock,
                currentVariant.stock,
                currentVariant.reservedStock,
              )
            ) {
              continue;
            }

            this.requireIntent(removedVariants);

            await tx.productVariant.update({
              where: {
                id: currentVariant.id,
              },
              data: {
                stock: incoming.stock,
              },
            });
            variantsChanged = true;
          }

          const newVariants = incomingVariants.filter(
            (variant) => !currentBySize.has(variant.size),
          );

          if (newVariants.length > 0) {
            this.requireIntent(removedVariants);

            // Valor esperado indica um tamanho que o cliente acredita já existir.
            if (newVariants.some((variant) => variant.expectedStock !== undefined)) {
              throw new ConflictException(
                'As variações deste produto mudaram enquanto ele era editado. Abra o produto novamente.',
              );
            }

            await tx.productVariant.createMany({
              data: newVariants.map((variant) => ({
                productId: id,
                size: variant.size,
                stock: variant.stock,
              })),
            });
            variantsChanged = true;
          }

          /** O agregado só é recalculado quando alguma variação mudou. */
          if (variantsChanged) {
            const aggregate = await tx.productVariant.aggregate({
              where: { productId: id },
              _sum: { stock: true },
            });

            nextPhysicalStock = aggregate._sum.stock ?? 0;
          }
        }
      } else if (current.variants.length > 0) {
        // Produto com variações: o total não é editável diretamente.
        if (requestedStock !== undefined && requestedStock !== current.stock) {
          throw new ConflictException(
            'O estoque deste produto é definido por tamanho. Abra o produto novamente.',
          );
        }
      } else if (requestedStock !== undefined) {
        /** Produto sem variantes. */
        if (
          this.changesStock(
            'do produto',
            requestedStock,
            expectedStock,
            current.stock,
            current.reservedStock,
          )
        ) {
          nextPhysicalStock = requestedStock;
        }
      }

      if (medias !== undefined) {
        await tx.media.deleteMany({
          where: {
            productId: id,
          },
        });
      }

      await tx.product.update({
        where: {
          id,
        },
        data: {
          name: name?.trim() ?? current.name,
          description,
          price: nextPrice,
          oldPrice: nextOldPrice,
          image,
          categoryId,
          slug,
          active: nextActive,
          wholesaleEnabled: nextWholesale,

          stock: nextPhysicalStock,

          medias:
            medias && medias.length > 0
              ? {
                  create: medias.map((url) => ({
                    url,
                    type: 'image',
                  })),
                }
              : undefined,
        },
      });

      // Produto que ganha grade agora nasce com ela completa.
      if (current.variants.length === 0 && (variants ?? []).length > 0) {
        await this.completeGrid(tx, id);
      }
      await this.applyVariantSettings(tx, id, variantSettings);

      return tx.product.findUnique({
        where: {
          id,
        },
        include: {
          medias: true,
          variants: true,
          category: true,
        },
      });
    });
  }

  @Delete(':id')
  async delete(@Param('id') id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id"
          FROM "Product"
          WHERE "id" = ${id}
          FOR UPDATE`,
      );

      const product = await tx.product.findUnique({
        where: {
          id,
        },
        select: {
          id: true,
          reservedStock: true,
          variants: {
            select: {
              reservedStock: true,
            },
          },
          _count: {
            select: {
              cartItems: true,
              orderItems: true,
            },
          },
        },
      });

      if (!product) {
        throw new BadRequestException('Produto não encontrado');
      }

      const variantReservedStock = product.variants.reduce(
        (sum, variant) => sum + variant.reservedStock,
        0,
      );

      if (product.reservedStock > 0 || variantReservedStock > 0) {
        throw new BadRequestException('Não é possível excluir um produto com unidades reservadas');
      }

      if (product._count.orderItems > 0) {
        throw new BadRequestException(
          'Não é possível excluir um produto que possui histórico de pedidos',
        );
      }

      if (product._count.cartItems > 0) {
        throw new BadRequestException('Não é possível excluir um produto presente em carrinhos');
      }

      return tx.product.delete({
        where: {
          id,
        },
      });
    });
  }
}
