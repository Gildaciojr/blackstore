import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import type { CustomerRequest } from '../auth/customer-jwt.guard';
import { RateLimiter } from '../security/rate-limiter';
import { CommunityService } from './community.service';

const WINDOW_MS = 60 * 60 * 1000;
const ATTEMPTS = 20;

/**
 * Confere a compra antes de o arquivo ser recebido: quem não pode enviar não ocupa a
 * memória do servidor. Vem depois do CustomerJwtGuard, que identifica a cliente.
 */
@Injectable()
export class UploadAccessGuard implements CanActivate {
  constructor(
    private readonly community: CommunityService,
    private readonly limiter: RateLimiter,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<CustomerRequest>();
    const customerId = request.customer?.id;
    const itemId = request.params.itemId;
    if (!customerId || typeof itemId !== 'string') return false;
    this.limiter.hit(`community:${customerId}`, ATTEMPTS, WINDOW_MS);
    await this.community.requireEligible(customerId, itemId);
    return true;
  }
}
