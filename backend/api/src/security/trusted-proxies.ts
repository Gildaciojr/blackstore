import type { NestExpressApplication } from '@nestjs/platform-express';

/**
 * TRUSTED_PROXIES: endereços ou faixas CIDR dos proxies reversos, separados por vírgula
 * (aceita "loopback"). Vazio significa não confiar em nenhum cabeçalho encaminhado.
 */
export function parseTrustedProxies(value: string | undefined) {
  const entries = (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
  // Uma faixa que cobre todos os endereços anularia a proteção.
  if (entries.some((entry) => /\/0+$/.test(entry))) {
    throw new Error('TRUSTED_PROXIES não pode confiar em todos os endereços.');
  }
  return entries;
}

export function applyTrustedProxies(app: NestExpressApplication, value: string | undefined) {
  const entries = parseTrustedProxies(value);
  // Um endereço inválido interrompe a inicialização em vez de ser ignorado.
  app.set('trust proxy', entries.length ? entries : false);
}
