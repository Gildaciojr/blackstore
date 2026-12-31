import { Body, Controller, ForbiddenException, Header, HttpCode, Post, Req } from '@nestjs/common';
import type { Request } from 'express';
import { clientAddress, RateLimiter } from '../security/rate-limiter';
import { RecordVisitDto } from './visits.dto';
import { deviceOf, isAutomated } from './visits.rules';
import { VisitsService } from './visits.service';

const MINUTE_MS = 60 * 1000;
/** Avisos por minuto e visitas novas por hora. Operadoras juntam muitos celulares em um endereço. */
const PER_ADDRESS = { events: 300, visits: 1_000 };
/** Proxy fora de TRUSTED_PROXIES: todos chegam com o endereço dele, e o limite é o da loja toda. */
const SHARED_ADDRESS = { events: 6_000, visits: 50_000 };

@Controller('visits')
export class VisitsController {
  constructor(
    private readonly visits: VisitsService,
    private readonly limiter: RateLimiter,
  ) {}

  /** Recebe o aviso e responde na hora; a gravação acontece depois. */
  @Post()
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  record(@Body() body: RecordVisitDto, @Req() request: Request) {
    // Todo navegador informa a origem; as que não são da loja já foram recusadas pelo CORS.
    if (!request.headers.origin) throw new ForbiddenException();

    // Usado só na memória, para o limite: o endereço não é gravado.
    const address = clientAddress(request);
    const shared =
      request.app.get('trust proxy') === false && request.headers['x-forwarded-for'] !== undefined;
    const limits = shared ? SHARED_ADDRESS : PER_ADDRESS;
    this.limiter.hit(`event:${address}`, limits.events, MINUTE_MS);

    const userAgent = request.headers['user-agent'];
    if (!userAgent || isAutomated(userAgent)) return;
    this.visits.enqueue({
      event: body.event,
      kind: body.kind,
      visitor: body.visitor ?? null,
      entry: body.entry === 'true',
      arrival: {
        entry: body.entry === 'true',
        referrer: body.ref,
        utmSource: body.source,
        utmMedium: body.medium,
        utmCampaign: body.campaign,
        click: body.ad,
      },
      device: deviceOf(userAgent, body.touch === 'true'),
      admit: () => this.limiter.hit(`visit:${address}`, limits.visits, 60 * MINUTE_MS),
    });
  }
}
