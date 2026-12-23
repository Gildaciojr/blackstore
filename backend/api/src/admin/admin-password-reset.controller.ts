import {
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsString, MaxLength, MinLength } from 'class-validator';
import type { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { clientAddress, RateLimiter } from '../security/rate-limiter';
import { RecoveryService } from '../auth/recovery.service';
import { hashSecret, normalizeRecoveryCode } from '../auth/recovery-secrets';
import { AdminJwtGuard } from './guards/admin-jwt.guard';

export class IssueResetLinkDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  recoveryCode!: string;
}

const WINDOW_MS = 15 * 60 * 1000;

export const adminActor = () => process.env.ADMIN_EMAIL ?? 'admin';

const REFUSED =
  'Identidade não comprovada. Sem um código de recuperação válido desta conta, o link não pode ser emitido.';

@Controller('admin/customers')
@UseGuards(AdminJwtGuard)
export class AdminPasswordResetController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recovery: RecoveryService,
    private readonly limiter: RateLimiter,
  ) {}

  @Get(':id/recovery')
  async status(@Param('id') id: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      select: { recoveryCodeHash: true },
    });
    if (!customer) throw new NotFoundException('Cliente não encontrado');
    const history = await this.prisma.adminAuditLog.findMany({
      where: { targetId: id, action: { startsWith: 'password-reset' } },
      orderBy: { createdAt: 'desc' },
      take: 10,
      select: { id: true, actor: true, action: true, createdAt: true },
    });
    return { hasRecoveryCode: Boolean(customer.recoveryCodeHash), history };
  }

  /**
   * A única prova aceita é o código que o próprio cliente gerou autenticado.
   * O administrador não vê nem escolhe senha: recebe apenas um link temporário.
   */
  @Post(':id/password-reset')
  async issue(@Param('id') id: string, @Body() body: IssueResetLinkDto, @Req() request: Request) {
    this.limiter.hit(`admin-reset:ip:${clientAddress(request)}`, 30, WINDOW_MS);
    this.limiter.hit(`admin-reset:account:${id}`, 5, WINDOW_MS);
    const customer = await this.prisma.customer.findUnique({
      where: { id },
      select: { recoveryCodeHash: true },
    });
    if (!customer) throw new NotFoundException('Cliente não encontrado');

    const codeHash = hashSecret(normalizeRecoveryCode(body.recoveryCode));
    if (customer.recoveryCodeHash !== codeHash) {
      await this.audit(id, 'password-reset-refused');
      throw new ConflictException(REFUSED);
    }

    return this.prisma.$transaction(async (tx) => {
      const issued = await this.recovery.issueResetToken(tx, id, codeHash, 'admin', REFUSED);
      await tx.adminAuditLog.create({
        data: { actor: adminActor(), action: 'password-reset-issued', targetId: id },
      });
      return issued;
    });
  }

  private audit(targetId: string, action: string) {
    return this.prisma.adminAuditLog.create({
      data: { actor: adminActor(), action, targetId },
    });
  }
}
