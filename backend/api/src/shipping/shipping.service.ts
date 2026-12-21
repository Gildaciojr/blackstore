import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { quoteShipping } from './shipping.rules';

@Injectable()
export class ShippingService {
  constructor(private prisma: PrismaService) {}

  async calculateShipping(cep: string) {
    return quoteShipping(this.prisma, cep);
  }
}
