import { Injectable } from '@nestjs/common';
import { commerceRules, publicProduct } from '../commerce/commerce';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class SearchService {
  constructor(private prisma: PrismaService) {}

  async searchProducts(query: string) {
    const rules = await commerceRules(this.prisma);
    const products = await this.prisma.product.findMany({
      where: {
        active: true,
        OR: [
          {
            name: {
              contains: query,
              mode: 'insensitive',
            },
          },
          {
            description: {
              contains: query,
              mode: 'insensitive',
            },
          },
          {
            category: {
              name: {
                contains: query,
                mode: 'insensitive',
              },
            },
          },
        ],
      },
      include: {
        category: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
    return products.map((product) => publicProduct(rules, product));
  }
}
