import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import {
  hashSecret,
  newRecoveryCode,
  newResetToken,
  normalizeRecoveryCode,
  RESET_TOKEN_TTL_MS,
} from './recovery-secrets';
import { EMAIL_OTP_ORIGIN, emailKeyFor } from './email-otp';

export const INVALID_CODE_MESSAGE = 'E-mail ou código de recuperação inválido.';
export const INVALID_LINK_MESSAGE = 'Link inválido ou expirado. Solicite um novo.';

@Injectable()
export class RecoveryService {
  constructor(private readonly prisma: PrismaService) {}

  async recoveryCodeStatus(customerId: string) {
    const account = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { recoveryCodeCreatedAt: true, recoveryCodeHash: true },
    });
    return { createdAt: account?.recoveryCodeHash ? account.recoveryCodeCreatedAt : null };
  }

  /** O código aparece uma única vez; gerar outro invalida o anterior e os links dele. */
  async createRecoveryCode(customerId: string, currentPassword: string) {
    const account = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: { password: true },
    });
    if (!account || !(await bcrypt.compare(currentPassword, account.password))) {
      // 400 e não 401: senha digitada errada não encerra a sessão da loja.
      throw new BadRequestException('Senha atual incorreta.');
    }

    const code = newRecoveryCode();
    const createdAt = new Date();
    await this.prisma.$transaction(async (tx) => {
      const locked = await this.lockAccount(tx, customerId);
      // Condicionado à senha conferida: uma redefinição simultânea prevalece.
      if (locked?.password !== account.password) {
        throw new BadRequestException('Não foi possível gerar o código.');
      }
      await tx.customer.update({
        where: { id: customerId },
        data: {
          recoveryCodeHash: hashSecret(normalizeRecoveryCode(code)),
          recoveryCodeCreatedAt: createdAt,
        },
      });
      await this.revokeTokens(tx, customerId);
    });
    return { code, createdAt };
  }

  /**
   * Troca o código por um link de 15 minutos. O código continua valendo até a senha
   * ser redefinida, para que um link perdido ou vencido possa ser pedido de novo.
   */
  async redeemRecoveryCode(email: string, code: string) {
    const codeHash = hashSecret(normalizeRecoveryCode(code));
    const owner = await this.prisma.customer.findFirst({
      where: { recoveryCodeHash: codeHash },
      select: { id: true, email: true },
    });
    if (!owner || owner.email.toLowerCase() !== email.toLowerCase()) {
      throw new BadRequestException(INVALID_CODE_MESSAGE);
    }

    return this.prisma.$transaction((tx) =>
      this.issueResetToken(tx, owner.id, codeHash, 'recovery-code', INVALID_CODE_MESSAGE),
    );
  }

  /** Só um link vale por vez. Sem o código atual da conta, nenhum é emitido. */
  async issueResetToken(
    tx: Prisma.TransactionClient,
    customerId: string,
    codeHash: string,
    origin: string,
    refusal: string,
  ) {
    const account = await this.lockAccount(tx, customerId);
    if (!account || account.recoveryCodeHash !== codeHash) {
      throw new BadRequestException(refusal);
    }
    await this.revokeTokens(tx, customerId);

    const token = newResetToken();
    const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await tx.passwordResetToken.create({
      data: {
        customerId,
        origin,
        expiresAt,
        codeHash,
        sessionVersion: account.sessionVersion,
        tokenHash: hashSecret(token),
      },
    });
    return { token, expiresAt };
  }

  async resetPassword(token: string, password: string) {
    const tokenHash = hashSecret(token);
    const usable = () => ({
      tokenHash,
      usedAt: null,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    });

    const found = await this.prisma.passwordResetToken.findFirst({
      where: usable(),
      select: { customerId: true, origin: true },
    });
    if (!found) throw new BadRequestException(INVALID_LINK_MESSAGE);

    // Mesmo algoritmo e custo do cadastro, calculado fora da transação.
    const passwordHash = await bcrypt.hash(password, 10);

    await this.prisma.$transaction(async (tx) => {
      const account = await this.lockAccount(tx, found.customerId);
      if (!account) throw new BadRequestException(INVALID_LINK_MESSAGE);
      const generation =
        found.origin === EMAIL_OTP_ORIGIN ? emailKeyFor(account.email) : account.recoveryCodeHash;
      if (!generation) throw new BadRequestException(INVALID_LINK_MESSAGE);

      // Consumo atômico, preso à geração atual do código e à versão da sessão.
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          ...usable(),
          codeHash: generation,
          sessionVersion: account.sessionVersion,
        },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) throw new BadRequestException(INVALID_LINK_MESSAGE);

      // Só aqui o código é consumido, junto com a troca da senha.
      await tx.customer.update({
        where: { id: found.customerId },
        data: {
          password: passwordHash,
          sessionVersion: { increment: 1 },
          recoveryCodeHash: null,
          recoveryCodeCreatedAt: null,
        },
      });
      await this.revokeTokens(tx, found.customerId);
      await tx.emailRecoveryChallenge.updateMany({
        where: { customerId: found.customerId },
        data: { codeHash: null },
      });
    });

    return { ok: true };
  }

  /**
   * Primeiro passo de toda transação de recuperação: trava a conta antes dos links.
   * A ordem única evita deadlock. NO KEY UPDATE não atrasa pedidos nem sacola.
   */
  async lockAccount(tx: Prisma.TransactionClient, customerId: string) {
    const rows = await tx.$queryRaw<
      { email: string; password: string; recoveryCodeHash: string | null; sessionVersion: number }[]
    >`SELECT "email", "password", "recoveryCodeHash", "sessionVersion" FROM "Customer"
      WHERE "id" = ${customerId} FOR NO KEY UPDATE`;
    return rows[0] ?? null;
  }

  revokeTokens(tx: Prisma.TransactionClient, customerId: string) {
    return tx.passwordResetToken.updateMany({
      where: { customerId, usedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
