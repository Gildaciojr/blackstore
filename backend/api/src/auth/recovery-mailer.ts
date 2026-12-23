import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { OTP_SECRET_MIN_LENGTH, OTP_TTL_MS } from './email-otp';

export const MAIL_MAX_ACTIVE = 2;
export const MAIL_MAX_QUEUED = 30;
/** Um código parado na fila por mais tempo que isso já não serve ao cliente. */
const MAIL_MAX_WAIT_MS = 2 * 60 * 1000;

/** Único e-mail enviado pela loja. Desligado enquanto o SMTP não estiver completo. */
@Injectable()
export class RecoveryMailer implements OnModuleDestroy {
  private readonly logger = new Logger(RecoveryMailer.name);
  private readonly transport: Transporter | null;
  private readonly from: string;
  private readonly queue: { to: string; code: string; queuedAt: number }[] = [];
  private active = 0;

  constructor() {
    const env = process.env;
    this.from = env.SMTP_FROM?.trim() ?? '';
    this.transport = this.createTransport(env);
  }

  get enabled() {
    return this.transport !== null;
  }

  private createTransport(env: NodeJS.ProcessEnv) {
    if (env.SMTP_ENABLED !== 'true') return null;

    const host = env.SMTP_HOST?.trim();
    const secure = env.SMTP_SECURE === 'true';
    const port = Number(env.SMTP_PORT || (secure ? 465 : 587));
    const missing = [
      !host && 'SMTP_HOST',
      !this.from && 'SMTP_FROM',
      !Number.isInteger(port) && 'SMTP_PORT',
      Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD) && 'SMTP_USER/SMTP_PASSWORD',
      (env.RECOVERY_OTP_SECRET?.length ?? 0) < OTP_SECRET_MIN_LENGTH && 'RECOVERY_OTP_SECRET',
    ].filter(Boolean);
    if (missing.length) {
      this.logger.error(`Recuperação por e-mail desativada. Revise: ${missing.join(', ')}.`);
      return null;
    }

    return createTransport({
      host,
      port,
      secure,
      // Sem TLS implícito, STARTTLS é obrigatório: nada segue em texto puro.
      requireTLS: !secure,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } : undefined,
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
      disableFileAccess: true,
      disableUrlAccess: true,
    });
  }

  /** Não espera o SMTP. Fila cheia descarta o envio: o cliente pode pedir de novo. */
  queueCode(to: string, code: string) {
    if (!this.transport) return;
    if (this.queue.length >= MAIL_MAX_QUEUED) {
      this.logger.error('Fila de envio cheia: um código não foi enviado.');
      return;
    }
    this.queue.push({ to, code, queuedAt: Date.now() });
    this.drain();
  }

  private drain() {
    while (this.active < MAIL_MAX_ACTIVE) {
      const next = this.queue.shift();
      if (!next) return;
      if (Date.now() - next.queuedAt > MAIL_MAX_WAIT_MS) continue;
      this.active += 1;
      void this.sendCode(next.to, next.code).finally(() => {
        this.active -= 1;
        this.drain();
      });
    }
  }

  /** Não lança erro e não registra destinatário nem código. */
  private async sendCode(to: string, code: string) {
    if (!this.transport) return;
    const minutes = OTP_TTL_MS / 60_000;
    try {
      await this.transport.sendMail({
        from: this.from,
        to: { name: '', address: to },
        subject: 'Seu código de acesso BLACKSTORE',
        text: [
          `Seu código para criar uma nova senha é: ${code}`,
          `Ele vale por ${minutes} minutos e só pode ser usado uma vez.`,
          'Se você não fez este pedido, ignore este e-mail: sua senha continua a mesma.',
          'A BLACKSTORE nunca pede este código por telefone ou mensagem.',
        ].join('\n\n'),
        html: `<div style="background:#0b0b0d;color:#ffffff;padding:32px;font-family:Arial,sans-serif;text-align:center">
<p style="color:#d4af37;letter-spacing:4px;font-size:18px;margin:0">BLACKSTORE</p>
<p style="margin:24px 0 8px">Seu código para criar uma nova senha</p>
<p style="color:#d4af37;font-size:34px;letter-spacing:8px;margin:0"><b>${code}</b></p>
<p style="margin:16px 0 0;font-size:13px">Vale por ${minutes} minutos e só pode ser usado uma vez.</p>
<p style="margin:16px 0 0;font-size:12px;color:#aaaaaa">Se você não fez este pedido, ignore este e-mail. Nunca informe este código a ninguém.</p>
</div>`,
      });
    } catch (error) {
      const reason =
        typeof error === 'object' && error !== null && 'code' in error
          ? String(error.code)
          : 'desconhecido';
      this.logger.error(`Falha ao enviar o código de recuperação (${reason}).`);
    }
  }

  onModuleDestroy() {
    this.queue.length = 0;
    this.transport?.close();
  }
}
