import { Injectable, NotFoundException } from '@nestjs/common';
import { commerceRules } from '../commerce/commerce';
import { publicOrder } from '../commerce/public-order';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { activeAddressFilter } from '../address/archived-address';

@Injectable()
export class CustomerService {
  constructor(private prisma: PrismaService) {}

  async getProfile(customerId: string) {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
      select: {
        id: true,
        name: true,
        surname: true,
        email: true,
        phone: true,
        cpf: true,
        createdAt: true,
        addresses: { where: activeAddressFilter },
        orders: true,
      },
    });

    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    return customer;
  }

  async updateProfile(customerId: string, data: UpdateCustomerDto) {
    return this.prisma.customer.update({
      where: { id: customerId },
      data,
      select: {
        id: true,
        name: true,
        surname: true,
        email: true,
        phone: true,
        cpf: true,
        createdAt: true,
      },
    });
  }

  async getOrders(customerId: string) {
    const rules = await commerceRules(this.prisma);
    const orders = await this.prisma.order.findMany({
      where: { customerId },
      include: {
        items: {
          include: {
            product: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
    return orders.map((order) => publicOrder(rules, order));
  }
}
