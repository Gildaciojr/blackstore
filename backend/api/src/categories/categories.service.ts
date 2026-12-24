import { Injectable } from '@nestjs/common';
import { commerceRules, publicProduct } from '../commerce/commerce';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCategoryDto } from './dto/create-category.dto';

@Injectable()
export class CategoriesService {
  constructor(private prisma: PrismaService) {}

  async create(data: CreateCategoryDto) {
    return await this.prisma.category.create({
      data,
    });
  }

  async findAll() {
    const rules = await commerceRules(this.prisma);
    const categories = await this.prisma.category.findMany({
      include: {
        products: { where: { active: true } },
      },
    });
    return categories.map((category) => ({
      ...category,
      products: category.products.map((product) => publicProduct(rules, product)),
    }));
  }

  async findBySlug(slug: string) {
    const rules = await commerceRules(this.prisma);
    const category = await this.prisma.category.findUnique({
      where: { slug },
      include: {
        products: { where: { active: true } },
      },
    });
    if (!category) return null;
    return {
      ...category,
      products: category.products.map((product) => publicProduct(rules, product)),
    };
  }
}
