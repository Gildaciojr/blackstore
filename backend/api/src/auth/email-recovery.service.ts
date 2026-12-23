import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  EMAIL_OTP_ORIGIN,
  emailKeyFor,
  failureLockMs,
  newOtp,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_MS,
  OTP_TOKEN_TTL_MS,
  OTP_TTL_MS,
  OTP_WINDOW_MS,
  otpHashFor,
  resendDelayMs,
} from './email-otp';
import { findCustomerByEmail } from './find-by-email';
import { RecoveryMailer } from './recovery-mailer';
import { hashSecret, newResetToken } from './recovery-secrets';
import { RecoveryService } from './recovery.service';

export const INVALID_OTP_MESSAGE = 'Código inválido ou expirado. Confira ou peça um novo.';
const UNAVAILABLE = 'O envio de código por e-mail não está disponível no momento.';

type Challenge = {
  customerId: string | null;
  codeHash: string | null;
  expiresAt: Date | null;
  usedAt: Date | null;
  attempts: number;
  sentAt: Date;
  windowStartedAt: Date;
  sendCount: number;
  failCount: number;
  lockedUntil: Date | null;
};

/** A espera informada é a mesma para endereços com e sem conta. */
function tooMany(waitMs: number) {
  const minutes = Math.ceil(waitMs / 60_000);
  const wait = minutes > 1 ? `${minutes} minutos` : '1 minuto';
  return new HttpException(`Aguarde ${wait} para tentar de novo.`, HttpStatus.TOO_MANY_REQUESTS);
}

/**
 * Exista conta ou não, o caminho no banco, as respostas e os limites são os mesmos.
 * A ordem das travas é sempre conta, depois o registro do código.
 */
@Injectable()
export class EmailRecoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly recovery: RecoveryService,
    private readonly mailer: RecoveryMailer,
  ) {}

  status() {
    return { enabled: this.mailer.enabled, resendSeconds: OTP_RESEND_MS / 1000 };
  }

  async requestCode(email: string) {
    const emailKey = this.requireKey(email);
    const { user } = await findCustomerByEmail(this.prisma, email);
    const code = newOtp();
    const codeHash = otpHashFor(emailKey, code);
    const now = new Date();

    // Só apaga o que já não conta: janela vencida, sem pausa e sem código ainda válido.
    await this.prisma.emailRecoveryChallenge.deleteMany({
      where: {
        windowStartedAt: { lt: new Date(now.getTime() - OTP_WINDOW_MS) },
        sentAt: { lt: new Date(now.getTime() - OTP_TTL_MS) },
        OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }],
      },
    });

    const sendCount = await this.prisma.$transaction(async (tx) => {
      await this.recovery.lockAccount(tx, user?.id ?? '');
      const created = await tx.emailRecoveryChallenge.createMany({
        data: [{ emailKey, sentAt: now, windowStartedAt: now }],
        skipDuplicates: true,
      });
      const current = await this.lockChallenge(tx, emailKey);
      if (!current) throw new ServiceUnavailableException(UNAVAILABLE);
      const availableAt = Math.max(
        created.count ? 0 : current.sentAt.getTime() + resendDelayMs(current.sendCount),
        current.lockedUntil?.getTime() ?? 0,
      );
      if (availableAt > now.getTime()) throw tooMany(availableAt - now.getTime());

      // Troca somente o código ainda não confirmado; um acesso já concedido continua valendo.
      await tx.emailRecoveryChallenge.update({
        where: { emailKey },
        data: {
          customerId: user?.id ?? null,
          codeHash,
          expiresAt: new Date(now.getTime() + OTP_TTL_MS),
          usedAt: null,
          attempts: 0,
          sentAt: now,
          sendCount: { increment: 1 },
        },
      });
      return current.sendCount + 1;
    });

    // Sem esperar o SMTP: o tempo e o resultado não revelam se a conta existe.
    // O destino é sempre o endereço registrado na conta, nunca o texto digitado.
    if (user) this.mailer.queueCode(user.email, code);
    return { ok: true, resendSeconds: resendDelayMs(sendCount) / 1000 };
  }

  async verifyCode(email: string, code: string) {
    const emailKey = this.requireKey(email);
    const codeHash = otpHashFor(emailKey, code);
    const known = await this.prisma.emailRecoveryChallenge.findUnique({
      where: { emailKey },
      select: { customerId: true },
    });

    // A falha é devolvida, e não lançada, para que a contagem seja gravada.
    const issued = await this.prisma.$transaction(async (tx) => {
      const account = await this.recovery.lockAccount(tx, known?.customerId ?? '');
      const current = await this.lockChallenge(tx, emailKey);
      const lockedFor = (current?.lockedUntil?.getTime() ?? 0) - Date.now();
      if (lockedFor > 0) throw tooMany(lockedFor);
      if (
        !current?.codeHash ||
        !current.expiresAt ||
        current.usedAt ||
        current.expiresAt.getTime() <= Date.now() ||
        current.attempts >= OTP_MAX_ATTEMPTS
      ) {
        return null;
      }
      const customerId = current.customerId;
      // Conta trocada entre a leitura e a trava, ou e-mail da conta alterado.
      const owned =
        customerId !== null &&
        customerId === known?.customerId &&
        account !== null &&
        emailKeyFor(account.email) === emailKey;
      if (current.codeHash !== codeHash || !owned) {
        const lockMs = failureLockMs(current.failCount + 1);
        await tx.emailRecoveryChallenge.update({
          where: { emailKey },
          data: {
            attempts: { increment: 1 },
            failCount: { increment: 1 },
            lockedUntil: lockMs ? new Date(Date.now() + lockMs) : null,
          },
        });
        return null;
      }

      await tx.emailRecoveryChallenge.update({ where: { emailKey }, data: { usedAt: new Date() } });
      await this.recovery.revokeTokens(tx, customerId);
      const token = newResetToken();
      const expiresAt = new Date(Date.now() + OTP_TOKEN_TTL_MS);
      await tx.passwordResetToken.create({
        data: {
          customerId,
          origin: EMAIL_OTP_ORIGIN,
          expiresAt,
          // Vínculo com o e-mail da conta, e não com o código: um reenvio não o desfaz.
          codeHash: emailKey,
          sessionVersion: account.sessionVersion,
          tokenHash: hashSecret(token),
        },
      });
      return { token, expiresAt };
    });

    if (!issued) throw new BadRequestException(INVALID_OTP_MESSAGE);
    return issued;
  }

  private requireKey(email: string) {
    const emailKey = this.mailer.enabled ? emailKeyFor(email) : null;
    if (!emailKey) throw new ServiceUnavailableException(UNAVAILABLE);
    return emailKey;
  }

  private async lockChallenge(tx: Prisma.TransactionClient, emailKey: string) {
    const rows = await tx.$queryRaw<Challenge[]>`
      SELECT "customerId", "codeHash", "expiresAt", "usedAt", "attempts", "sentAt",
             "windowStartedAt", "sendCount", "failCount", "lockedUntil"
      FROM "EmailRecoveryChallenge" WHERE "emailKey" = ${emailKey} FOR UPDATE`;
    return rows[0] ?? null;
  }
}
