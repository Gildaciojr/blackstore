import { createHash, randomBytes } from 'crypto';

export const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

/** Sem 0, 1, I e O, para o cliente copiar o código sem confundir caracteres. */
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 26; // 130 bits

export const newResetToken = () => randomBytes(32).toString('base64url');

export function newRecoveryCode() {
  const bytes = randomBytes(CODE_LENGTH);
  // 256 é múltiplo de 32: o resto não favorece nenhum caractere.
  const code = Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join('');
  return code.match(/.{1,5}/g)!.join('-');
}

export const normalizeRecoveryCode = (value: string) =>
  value.toUpperCase().replace(/[^0-9A-Z]/g, '');

/** SHA-256 basta: os segredos são aleatórios e longos, sem ataque de dicionário possível. */
export const hashSecret = (value: string) => createHash('sha256').update(value).digest('hex');
