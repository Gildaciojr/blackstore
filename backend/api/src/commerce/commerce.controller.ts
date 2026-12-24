import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { AdminJwtGuard } from '../admin/guards/admin-jwt.guard';
import { PrismaService } from '../prisma/prisma.service';
import { commerceRules, DEFAULT_RULES } from './commerce';
import { UpdateCommerceDto } from './dto';

@Controller()
export class CommerceController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('commerce')
  async read() {
    const rules = await commerceRules(this.prisma);
    return {
      enabled: rules.enabled,
      wholesaleMinPieces: rules.wholesaleMinPieces,
      wholesaleDiscountCents: rules.wholesaleDiscountCents,
      preparationMinDays: rules.preparationMinDays,
      preparationMaxDays: rules.preparationMaxDays,
      updatedAt: 'updatedAt' in rules ? (rules.updatedAt as Date) : null,
    };
  }

  @Patch('admin/commerce')
  @UseGuards(AdminJwtGuard)
  async update(@Body() body: UpdateCommerceDto) {
    const { expectedUpdatedAt, ...changes } = body;
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "CommerceSettings" WHERE "id" = 1 FOR UPDATE`;
      const current = await tx.commerceSettings.findUnique({ where: { id: 1 } });
      if (
        current &&
        current.updatedAt.toISOString() !== new Date(expectedUpdatedAt).toISOString()
      ) {
        throw new ConflictException(
          'As configurações mudaram depois que esta tela foi aberta. Recarregue e confira.',
        );
      }
      const next = { ...(current ?? DEFAULT_RULES), ...changes };
      if (next.preparationMaxDays < next.preparationMinDays) {
        throw new BadRequestException('O prazo máximo não pode ser menor que o mínimo.');
      }
      const activatedAt = next.enabled ? (current?.activatedAt ?? new Date()) : undefined;
      await tx.commerceSettings.upsert({
        where: { id: 1 },
        create: { ...DEFAULT_RULES, ...changes, activatedAt, id: 1 },
        update: { ...changes, activatedAt },
      });
    });
    return this.read();
  }
}
