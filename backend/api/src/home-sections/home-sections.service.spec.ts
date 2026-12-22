import { PrismaService } from '../prisma/prisma.service';
import { HomeSectionsService } from './home-sections.service';

const item = {
  id: 'item-1',
  position: 1,
  imageOverride: null,
  product: {
    id: 'p1',
    image: '/images/a.jpg',
    stock: 5,
    reservedStock: 2,
    variants: [
      { id: 'v1', size: 'M', stock: 3, reservedStock: 3 },
      { id: 'v2', size: 'G', stock: 2, reservedStock: 0 },
    ],
  },
};

describe('HomeSectionsService: estoque da vitrine', () => {
  it('publica o disponível (físico menos reservado) em todas as seções', async () => {
    const findMany = () => Promise.resolve([item]);
    const prisma = {
      homeSectionItem: { findMany },
      lookbookItem: { findMany },
      weeklyBestSeller: { findMany },
    };
    const service = new HomeSectionsService(prisma as unknown as PrismaService);

    const home = await service.getHome();

    for (const section of [
      home.hero,
      home.launches,
      home.promotions,
      home.lookbook,
      home.bestSellers,
    ]) {
      expect(section[0].product.stock).toBe(3);
      expect(section[0].product.variants.map((variant) => variant.stock)).toEqual([0, 2]);
    }
    // O registro original não é alterado.
    expect(item.product.stock).toBe(5);
  });
});
