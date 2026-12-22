import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAddressDto } from './dto/create-address.dto';
import { UpdateAddressDto } from './dto/update-address.dto';
import { Prisma } from '@prisma/client';
import { ARCHIVED_ADDRESS_PREFIX, activeAddressFilter, cleanAddressName } from './archived-address';

@Injectable()
export class AddressService {
  constructor(private prisma: PrismaService) {}

  create(data: CreateAddressDto) {
    return this.prisma.address.create({
      data: { ...data, name: cleanAddressName(data.name) },
    });
  }

  findAll(customerId: string) {
    return this.prisma.address.findMany({
      where: { customerId, ...activeAddressFilter },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  /**
   * Trava o endereço até o fim da transação. A criação de pedido trava a mesma
   * linha, então um pedido em andamento é sempre visto aqui.
   */
  private async lockOwned(tx: Prisma.TransactionClient, id: string, customerId: string) {
    await tx.$queryRaw(Prisma.sql`SELECT "id" FROM "Address" WHERE "id" = ${id} FOR UPDATE`);

    const address = await tx.address.findFirst({
      where: { id, customerId, ...activeAddressFilter },
    });

    if (!address) {
      throw new NotFoundException('Address not found');
    }

    const orders = await tx.order.count({ where: { addressId: id } });

    return { address, usedByOrders: orders > 0 };
  }

  async update(id: string, data: UpdateAddressDto, authenticatedCustomerId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { address, usedByOrders } = await this.lockOwned(tx, id, authenticatedCustomerId);
      const changes = {
        ...data,
        ...(data.name === undefined ? {} : { name: cleanAddressName(data.name) }),
      };

      if (!usedByOrders) {
        return tx.address.update({ where: { id }, data: changes });
      }

      // Há pedido ligado a este endereço: ele é preservado e nasce uma cópia editada.
      const current = {
        name: address.name,
        street: address.street,
        number: address.number,
        complement: address.complement,
        district: address.district,
        city: address.city,
        state: address.state,
        zipCode: address.zipCode,
      };
      await tx.address.update({
        where: { id },
        data: { name: `${ARCHIVED_ADDRESS_PREFIX}${address.name}` },
      });

      return tx.address.create({
        data: { ...current, ...changes, customerId: authenticatedCustomerId },
      });
    });
  }

  async delete(id: string, authenticatedCustomerId: string) {
    return this.prisma.$transaction(async (tx) => {
      const { address, usedByOrders } = await this.lockOwned(tx, id, authenticatedCustomerId);

      if (!usedByOrders) {
        return tx.address.delete({ where: { id } });
      }

      return tx.address.update({
        where: { id },
        data: { name: `${ARCHIVED_ADDRESS_PREFIX}${address.name}` },
      });
    });
  }
}
