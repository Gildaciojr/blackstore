import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';

const MAX_KEYS = 20_000;

/**
 * Janela fixa em memória. A API roda em uma única instância; reiniciar zera a
 * contagem, o que é aceitável porque os segredos protegidos têm 128 bits ou mais.
 */
@Injectable()
export class RateLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  hit(key: string, limit: number, windowMs: number, now = Date.now()) {
    const current = this.windows.get(key);
    if (!current || current.resetAt <= now) {
      if (this.windows.size >= MAX_KEYS) this.prune(now);
      this.windows.set(key, { count: 1, resetAt: now + windowMs });
      return;
    }
    current.count += 1;
    if (current.count > limit) {
      throw new HttpException(
        'Muitas tentativas. Aguarde alguns minutos e tente novamente.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private prune(now: number) {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
    // Sem nada vencido, descarta as chaves mais antigas para limitar a memória.
    for (const key of this.windows.keys()) {
      if (this.windows.size < MAX_KEYS) break;
      this.windows.delete(key);
    }
  }
}

/**
 * Endereço de quem chamou. O Express só lê X-Forwarded-For quando a conexão vem de um
 * proxy listado em TRUSTED_PROXIES; sem isso, vale o endereço da conexão direta.
 */
export function clientAddress(request: Request) {
  return request.ip || request.socket.remoteAddress || 'unknown';
}
