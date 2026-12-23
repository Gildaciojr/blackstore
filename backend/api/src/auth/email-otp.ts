import { createHmac, randomInt } from 'crypto';

export const EMAIL_OTP_ORIGIN = 'email-otp';
export const OTP_TTL_MS = 10 * 60 * 1000;
export const OTP_TOKEN_TTL_MS = 10 * 60 * 1000;
export const OTP_RESEND_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
const MINUTE = 60 * 1000;
/** Os contadores por endereço valem por 6 horas. Pedir outro código não os reinicia. */
export const OTP_WINDOW_MS = 6 * 60 * MINUTE;

/** Espera até o próximo envio: 1 minuto nos três primeiros, depois 5 e por fim 15. */
export const resendDelayMs = (sendCount: number) =>
  sendCount < 3 ? OTP_RESEND_MS : sendCount < 6 ? 5 * MINUTE : 15 * MINUTE;

/** A cada 5 erros, a partir do décimo: pausa de 15, 30 e no máximo 60 minutos. */
export const failureLockMs = (failCount: number) =>
  failCount < 2 * OTP_MAX_ATTEMPTS || failCount % OTP_MAX_ATTEMPTS !== 0
    ? 0
    : Math.min(15 * 2 ** (failCount / OTP_MAX_ATTEMPTS - 2), 60) * MINUTE;

export const OTP_SECRET_MIN_LENGTH = 32;

export const OTP_DIGITS = 8;
export const newOtp = () =>
  randomInt(0, 10 ** OTP_DIGITS)
    .toString()
    .padStart(OTP_DIGITS, '0');

/** Oito dígitos têm poucas combinações: só o segredo do servidor protege o que é guardado. */
function hmac(value: string) {
  const secret = process.env.RECOVERY_OTP_SECRET;
  if (!secret || secret.length < OTP_SECRET_MIN_LENGTH) {
    // Sem o segredo, nada gravado antes pode ser conferido.
    return null;
  }
  return createHmac('sha256', secret).update(value).digest('hex');
}

export const emailKeyFor = (email: string) => hmac(`email:${email.trim().toLowerCase()}`);
export const otpHashFor = (emailKey: string, code: string) => hmac(`code:${emailKey}:${code}`);
