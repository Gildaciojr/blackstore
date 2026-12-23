/**
 * Fase 09.2 com PostgreSQL real e SMTP simulado com TLS. Nenhum e-mail sai da máquina.
 * Apaga tabelas: só roda no banco criado por test/support/provision-disposable-db.sh.
 */
import { Logger, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { Client } from 'pg';
import request from 'supertest';

import { CustomerModule } from '../customer/customer.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { RateLimiter } from '../security/rate-limiter';
import { AuthModule } from './auth.module';
import { newOtp } from './email-otp';
import { RecoveryMailer } from './recovery-mailer';
import {
  assertDisposableConnection,
  readDisposableTarget,
} from '../../test/support/disposable-database';
import { startFakeSmtp } from '../../test/support/fake-smtp';

const CERTS = process.env.SMTP_TEST_CERTS;
const suite = process.env.TEST_DATABASE_URL && CERTS ? describe : describe.skip;

const SECRET = 'segredo-de-teste-com-mais-de-32-caracteres';
const PREFIX = '/auth/recovery/email';

suite('Fase 09.2: código por e-mail', () => {
  const saved = { ...process.env };
  let smtp: Awaited<ReturnType<typeof startFakeSmtp>>;
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let ana: string;
  let assertDisposable: () => Promise<void>;
  const logged: string[] = [];

  const server = () => app.getHttpServer();
  const clearLimits = () => app.get(RateLimiter)['windows'].clear();

  async function buildApp(env: Record<string, string>) {
    Object.assign(process.env, env);
    const moduleRef = await Test.createTestingModule({
      imports: [PrismaModule, AuthModule, CustomerModule],
    }).compile();
    const built = moduleRef.createNestApplication<NestExpressApplication>();
    built.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await built.init();
    return built;
  }

  const smtpEnv = (port: number) => ({
    SMTP_ENABLED: 'true',
    SMTP_HOST: 'localhost',
    SMTP_PORT: String(port),
    SMTP_SECURE: 'true',
    SMTP_USER: 'loja',
    SMTP_PASSWORD: 'senha-ficticia-smtp',
    SMTP_FROM: 'BLACKSTORE <nao-responda@teste.invalid>',
    RECOVERY_OTP_SECRET: SECRET,
  });

  beforeAll(async () => {
    for (const method of ['log', 'warn', 'error', 'debug'] as const) {
      jest.spyOn(Logger.prototype, method).mockImplementation((...parts: unknown[]) => {
        logged.push(parts.map(String).join(' '));
      });
    }
    const target = readDisposableTarget(process.env);
    const client = new Client({ connectionString: target.url });
    await client.connect();
    try {
      await assertDisposableConnection(async (sql) => (await client.query(sql)).rows, target);
    } finally {
      await client.end();
    }
    Object.assign(process.env, {
      DATABASE_URL: target.url,
      JWT_SECRET: 'int-customer-secret',
      ADMIN_JWT_SECRET: 'int-admin-secret',
    });
    smtp = await startFakeSmtp({ cert: `${CERTS}/smtp.crt`, key: `${CERTS}/smtp.key` });
    app = await buildApp(smtpEnv(smtp.port));
    prisma = app.get(PrismaService);
    assertDisposable = () =>
      assertDisposableConnection(
        (sql) => prisma.$queryRawUnsafe<Record<string, unknown>[]>(sql),
        target,
      );
  });

  beforeEach(async () => {
    await assertDisposable();
    await prisma.$executeRawUnsafe(
      'TRUNCATE "EmailRecoveryChallenge", "PasswordResetToken", "Customer" CASCADE',
    );
    clearLimits();
    smtp.mails.length = 0;
    smtp.behaviour.rejectRecipients = false;
    ana = (await create('Ana@Teste.invalid')).id;
  });

  afterAll(async () => {
    await app?.close();
    await smtp?.close();
    jest.restoreAllMocks();
    process.env = saved;
  });

  async function create(email: string) {
    return prisma.customer.create({
      data: { name: 'Ana', surname: 'Teste', email, password: await bcrypt.hash('senha123', 10) },
    });
  }

  const ask = (email: string) => request(server()).post(`${PREFIX}/request`).send({ email });
  const verify = (email: string, code: string) =>
    request(server()).post(`${PREFIX}/verify`).send({ email, code });
  const reset = (token: string, password: string) =>
    request(server()).post('/auth/recovery/reset').send({ token, password });
  const login = (email: string, password: string) =>
    request(server()).post('/auth/login').send({ email, password });

  async function until(condition: () => boolean, timeout = 5000) {
    const start = Date.now();
    while (!condition()) {
      if (Date.now() - start > timeout) throw new Error('tempo esgotado');
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  }

  async function sentCode(index = 0) {
    await until(() => smtp.mails.length > index);
    const found = /nova senha =?(?:\r\n)?.{0,8}?(\d{8})/.exec(
      smtp.mails[index].data.replace(/=\r\n/g, ''),
    );
    const code =
      found?.[1] ?? /\b(\d{8})\b/.exec(smtp.mails[index].data.replace(/=\r\n/g, ''))?.[1];
    if (!code) throw new Error('código não encontrado');
    return code;
  }

  const wrong = (code: string) => ((Number(code) + 1) % 100_000_000).toString().padStart(8, '0');
  const skipCooldown = () =>
    prisma.emailRecoveryChallenge.updateMany({ data: { sentAt: new Date(Date.now() - 61_000) } });

  /** Faz o papel do tempo: libera o próximo envio e encerra a pausa. */
  const skipWaits = () =>
    prisma.emailRecoveryChallenge.updateMany({
      data: { sentAt: new Date(Date.now() - 16 * 60_000), lockedUntil: null },
    });

  async function tokenFor(email: string, index = 0) {
    await ask(email).expect(200);
    const response = await verify(email, await sentCode(index)).expect(200);
    return (response.body as { token: string }).token;
  }

  it('redefine a senha pelo código e encerra as sessões anteriores', async () => {
    const before = await login('ana@teste.invalid', 'senha123').expect(201);
    const bearer = `Bearer ${(before.body as { token: string }).token}`;
    const token = await tokenFor('ana@teste.invalid');

    // Endereço registrado na conta (o domínio não diferencia maiúsculas), não o texto digitado.
    expect(smtp.mails[0].to).toEqual(['Ana@teste.invalid']);
    await reset(token, 'novaSenha456').expect(200);
    await login('ana@teste.invalid', 'senha123').expect(401);
    await login('ana@teste.invalid', 'novaSenha456').expect(201);
    await request(server())
      .get(`/customer/${ana}/profile`)
      .set('Authorization', bearer)
      .expect(401);
    await reset(token, 'outraSenha789').expect(400);
  });

  it('gera oito dígitos, inclusive com zeros à esquerda', () => {
    const codes = Array.from({ length: 2000 }, newOtp);
    expect(codes.every((code) => /^\d{8}$/.test(code))).toBe(true);
    expect(codes.some((code) => code.startsWith('0'))).toBe(true);
  });

  it('não guarda o código nem um resumo sem segredo, e não o registra', async () => {
    await ask('ana@teste.invalid').expect(200);
    const code = await sentCode();
    const row = await prisma.emailRecoveryChallenge.findFirstOrThrow();
    expect(JSON.stringify(row)).not.toContain(code);
    expect(row.codeHash).not.toBe(createHash('sha256').update(code).digest('hex'));
    expect(row.emailKey).not.toContain('ana');
    expect(logged.join('\n')).not.toContain(code);
  });

  it('responde igual para conta existente e inexistente em todo o fluxo', async () => {
    const observe = async (email: string) => {
      const seen: [number, unknown][] = [];
      const keep = (response: request.Response) => seen.push([response.status, response.body]);
      keep(await ask(email));
      keep(await ask(email));
      for (let i = 0; i < 6; i += 1) keep(await verify(email, '00000000'));
      return seen;
    };
    const known = await observe('ana@teste.invalid');
    const unknown = await observe('ninguem@teste.invalid');
    // Há uma chance em cem milhões de "00000000" ser o código sorteado.
    expect(unknown).toEqual(known);
    expect(known.map(([status]) => status)).toEqual([200, 429, 400, 400, 400, 400, 400, 400]);
    await until(() => smtp.mails.length === 1);
    expect(smtp.mails).toHaveLength(1);
  });

  it('recusa código errado, expirado e após cinco tentativas', async () => {
    await ask('ana@teste.invalid').expect(200);
    const code = await sentCode();
    for (let i = 0; i < 5; i += 1) await verify('ana@teste.invalid', wrong(code)).expect(400);
    await verify('ana@teste.invalid', code).expect(400);

    await skipCooldown();
    await ask('ana@teste.invalid').expect(200);
    const second = await sentCode(1);
    await prisma.emailRecoveryChallenge.updateMany({
      data: { expiresAt: new Date(Date.now() - 1) },
    });
    await verify('ana@teste.invalid', second).expect(400);
  });

  it('reenvio invalida o código não confirmado, mas não o acesso já concedido', async () => {
    await ask('ana@teste.invalid').expect(200);
    const first = await sentCode();
    await skipCooldown();
    await ask('ana@teste.invalid').expect(200);
    const second = await sentCode(1);
    if (first !== second) await verify('ana@teste.invalid', first).expect(400);
    const response = await verify('ana@teste.invalid', second).expect(200);
    await verify('ana@teste.invalid', second).expect(400);
    const { token } = response.body as { token: string };

    // Pedidos anônimos depois da confirmação, inclusive até a pausa por erros.
    for (let i = 0; i < 3; i += 1) {
      await skipWaits();
      clearLimits();
      await ask('ana@teste.invalid').expect(200);
      const code = await sentCode(2 + i);
      for (let n = 0; n < 5; n += 1) {
        const refused = await verify('ana@teste.invalid', wrong(code));
        expect([400, 429]).toContain(refused.status);
      }
    }
    await reset(token, 'novaSenha456').expect(200);
    await reset(token, 'outraSenha789').expect(400);
    await login('ana@teste.invalid', 'novaSenha456').expect(201);
  });

  it('o acesso concedido por e-mail vence em 10 minutos', async () => {
    const token = await tokenFor('ana@teste.invalid');
    const issued = await prisma.passwordResetToken.findFirstOrThrow();
    const lifetime = issued.expiresAt.getTime() - issued.createdAt.getTime();
    expect(Math.round(lifetime / 60_000)).toBe(10);
    await prisma.passwordResetToken.updateMany({ data: { expiresAt: new Date(Date.now() - 1) } });
    await reset(token, 'novaSenha456').expect(400);
  });

  it('a espera entre envios cresce e não passa de 15 minutos', async () => {
    const delays: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      const response = await ask('ana@teste.invalid').expect(200);
      delays.push((response.body as { resendSeconds: number }).resendSeconds);
      await ask('ana@teste.invalid').expect(429);
      await skipWaits();
      clearLimits();
    }
    expect(delays).toEqual([60, 60, 300, 300, 300, 900, 900, 900, 900, 900, 900, 900]);
    await prisma.emailRecoveryChallenge.updateMany({
      data: { sentAt: new Date(Date.now() - 61_000) },
    });
    await ask('ana@teste.invalid').expect(429);
  });

  it('pausa após erros repetidos, por no máximo uma hora, sem bloquear login', async () => {
    const pauses: number[] = [];
    for (let round = 0; round < 6; round += 1) {
      await ask('ana@teste.invalid').expect(200);
      const code = await sentCode(round);
      for (let i = 0; i < 5; i += 1) await verify('ana@teste.invalid', wrong(code)).expect(400);
      const row = await prisma.emailRecoveryChallenge.findFirstOrThrow();
      const pause = row.lockedUntil ? row.lockedUntil.getTime() - Date.now() : 0;
      pauses.push(Math.round(pause / 60_000));
      if (pause > 0) {
        await verify('ana@teste.invalid', code).expect(429);
        await prisma.emailRecoveryChallenge.updateMany({
          data: { sentAt: new Date(Date.now() - 16 * 60_000) },
        });
        await ask('ana@teste.invalid').expect(429);
        await login('ana@teste.invalid', 'senha123').expect(201);
      }
      await skipWaits();
      clearLimits();
    }
    expect(pauses).toEqual([0, 15, 30, 60, 60, 60]);
  });

  it('os contadores só recomeçam depois de 6 horas e sem código válido', async () => {
    await ask('ana@teste.invalid').expect(200);
    await prisma.emailRecoveryChallenge.updateMany({
      data: { sendCount: 9, failCount: 9, windowStartedAt: new Date(Date.now() - 7 * 3600_000) },
    });
    // Código recém-enviado: nada é apagado.
    await ask('outra@teste.invalid').expect(200);
    await ask('ana@teste.invalid').expect(429);
    await skipWaits();
    clearLimits();
    const response = await ask('ana@teste.invalid').expect(200);
    expect((response.body as { resendSeconds: number }).resendSeconds).toBe(60);
  });

  it('limita os pedidos por endereço IP', async () => {
    for (let i = 0; i < 10; i += 1) await ask(`x${i}@teste.invalid`).expect(200);
    await ask('x10@teste.invalid').expect(429);
    for (let i = 0; i < 30; i += 1) await verify(`x${i}@teste.invalid`, '00000000').expect(400);
    await verify('x30@teste.invalid', '00000000').expect(429);
  });

  it('é atômico sob concorrência', async () => {
    const asks = await Promise.all(Array.from({ length: 6 }, () => ask('ana@teste.invalid')));
    expect(asks.map((r) => r.status).sort()).toEqual([200, 429, 429, 429, 429, 429]);
    const code = await sentCode();

    const guesses = await Promise.all(
      Array.from({ length: 4 }, () => verify('ana@teste.invalid', wrong(code))),
    );
    expect(guesses.every((r) => r.status === 400)).toBe(true);
    expect((await prisma.emailRecoveryChallenge.findFirstOrThrow()).attempts).toBe(4);

    const rights = await Promise.all(
      Array.from({ length: 5 }, () => verify('ana@teste.invalid', code)),
    );
    expect(rights.map((r) => r.status).sort()).toEqual([200, 400, 400, 400, 400]);
    const token = (rights.find((r) => r.status === 200)!.body as { token: string }).token;
    const resets = await Promise.all([reset(token, 'novaSenha456'), reset(token, 'outraSenha789')]);
    expect(resets.map((r) => r.status).sort()).toEqual([200, 400]);
  });

  it('não entrega o código de uma conta a outra com e-mail ambíguo', async () => {
    await create('dup@teste.invalid');
    await create('DUP@teste.invalid');
    // Grafia que não é exata de nenhuma das duas: nada é enviado.
    await ask('Dup@teste.invalid').expect(200);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(smtp.mails).toHaveLength(0);
    await skipCooldown();
    await ask('DUP@teste.invalid').expect(200);
    await until(() => smtp.mails.length === 1);
    expect(smtp.mails[0].to).toEqual(['DUP@teste.invalid']);
  });

  it('deixa de valer se o e-mail da conta mudar', async () => {
    const token = await tokenFor('ana@teste.invalid');
    await prisma.customer.update({ where: { id: ana }, data: { email: 'nova@teste.invalid' } });
    await reset(token, 'novaSenha456').expect(400);
  });

  it('valida o formato e o limite de 72 bytes', async () => {
    // Nem os 6 dígitos da versão anterior, nem 7 ou 9.
    for (const size of [6, 7, 9]) {
      await verify('ana@teste.invalid', '1'.repeat(size)).expect(400);
    }
    await ask('sem-arroba').expect(400);
    const token = await tokenFor('ana@teste.invalid');
    await reset(token, 'é'.repeat(37)).expect(400);
    await reset(token, 'é'.repeat(36)).expect(200);
  });

  async function savedCode() {
    const session = await login('ana@teste.invalid', 'senha123').expect(201);
    const generated = await request(server())
      .post('/auth/recovery-code')
      .set('Authorization', `Bearer ${(session.body as { token: string }).token}`)
      .send({ currentPassword: 'senha123' })
      .expect(201);
    return (generated.body as { code: string }).code;
  }

  const redeem = (code: string) =>
    request(server()).post('/auth/recovery/redeem').send({ email: 'ana@teste.invalid', code });

  it('pedido por e-mail não afeta o código salvo nem o acesso aberto por ele', async () => {
    const code = await savedCode();
    const redeemed = await redeem(code).expect(200);
    await ask('ana@teste.invalid').expect(200);
    await reset((redeemed.body as { token: string }).token, 'novaSenha456').expect(200);
    // A redefinição também encerra o código enviado por e-mail e ainda não confirmado.
    await verify('ana@teste.invalid', await sentCode()).expect(400);
  });

  it('só o acesso comprovado por último vale, seja por e-mail ou código salvo', async () => {
    const code = await savedCode();
    const bySaved = (await redeem(code).expect(200)).body as { token: string };
    const byEmail = await tokenFor('ana@teste.invalid');
    await reset(bySaved.token, 'novaSenha456').expect(400);
    const again = (await redeem(code).expect(200)).body as { token: string };
    await reset(byEmail, 'novaSenha456').expect(400);
    await reset(again.token, 'novaSenha456').expect(200);
  });

  it('redefinir por e-mail encerra o código salvo', async () => {
    const code = await savedCode();
    const token = await tokenFor('ana@teste.invalid');
    await reset(token, 'novaSenha456').expect(200);
    await redeem(code).expect(400);
  });

  it('falha de SMTP não derruba a API nem muda a resposta', async () => {
    smtp.behaviour.rejectRecipients = true;
    const before = logged.length;
    await ask('ana@teste.invalid').expect(200, { ok: true, resendSeconds: 60 });
    await until(() => logged.length > before);
    expect(logged.slice(before).join(' ')).toContain('Falha ao enviar');
    expect(logged.slice(before).join(' ')).not.toContain('@teste');
    await login('ana@teste.invalid', 'senha123').expect(201);
  });

  async function withSmtp(
    options: { cert?: string; key?: string },
    env: Record<string, string>,
    check: (fake: typeof smtp) => Promise<void>,
  ) {
    const fake = await startFakeSmtp(options);
    const other = await buildApp({ ...smtpEnv(fake.port), ...env });
    const previous = app;
    app = other;
    try {
      await check(fake);
    } finally {
      app = previous;
      await other.close();
      await fake.close();
      Object.assign(process.env, smtpEnv(smtp.port));
    }
  }

  async function expectNoDelivery(fake: typeof smtp) {
    const before = logged.length;
    await ask('ana@teste.invalid').expect(200);
    await until(
      () => logged.slice(before).some((line) => line.includes('Falha ao enviar')),
      20_000,
    );
    expect(fake.mails).toHaveLength(0);
    expect(fake.commands).not.toContain('AUTH');
  }

  it('não acumula envios quando o SMTP não responde', async () => {
    await withSmtp({ cert: `${CERTS}/smtp.crt`, key: `${CERTS}/smtp.key` }, {}, async (fake) => {
      fake.behaviour.silent = true;
      const mailer = app.get(RecoveryMailer);
      const before = logged.length;
      for (let i = 0; i < 35; i += 1) mailer.queueCode('x@teste.invalid', '12345678');
      expect(mailer['active']).toBe(2);
      expect(mailer['queue']).toHaveLength(30);
      const full = logged.slice(before).filter((line) => line.includes('Fila de envio cheia'));
      expect(full).toHaveLength(3);
      await ask('ana@teste.invalid').expect(200);
      await login('ana@teste.invalid', 'senha123').expect(201);
      mailer['queue'].length = 0;
    });
  }, 30_000);

  it('recusa certificado não confiável', async () => {
    await withSmtp({ cert: `${CERTS}/outro.crt`, key: `${CERTS}/outro.key` }, {}, expectNoDelivery);
  });

  it('não envia credenciais sem STARTTLS', async () => {
    await withSmtp({}, { SMTP_SECURE: 'false' }, expectNoDelivery);
  });

  it('fica desativado sem SMTP ou sem o segredo', async () => {
    const variants: Record<string, string>[] = [
      { SMTP_ENABLED: 'false' },
      { RECOVERY_OTP_SECRET: 'curto' },
    ];
    for (const env of variants) {
      await withSmtp({}, env, async (fake) => {
        await request(server()).get(PREFIX).expect(200, { enabled: false, resendSeconds: 60 });
        await ask('ana@teste.invalid').expect(503);
        await verify('ana@teste.invalid', '00000000').expect(503);
        expect(fake.commands).toEqual([]);
        await login('ana@teste.invalid', 'senha123').expect(201);
      });
    }
  });
});
