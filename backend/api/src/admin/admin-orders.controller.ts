import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { pendingQuantity, preparationStatus } from '../commerce/commerce';
import { lockOrder } from '../payment/payment-attempts';
import { LOGISTICS_TRANSITIONS } from './order-status';
import { PrismaService } from '../prisma/prisma.service';
import { AdminJwtGuard } from './guards/admin-jwt.guard';
import { adminCustomerSelect } from './admin-customer.select';
import { UpdateTrackingDto } from './dto/update-tracking.dto';

@Controller('admin/orders')
@UseGuards(AdminJwtGuard)
export class AdminOrdersController {
  constructor(private prisma: PrismaService) {}

  private withPreparation<
    O extends {
      paidAt?: Date | null;
      preparationMaxDays?: number | null;
      reservationStatus?: string | null;
      status: string;
      items: { quantity: number; allocatedQuantity?: number | null }[];
    },
  >(order: O) {
    const waiting =
      order.reservationStatus === 'COMMITTED' && ['paid', 'processing'].includes(order.status);
    const pending = waiting ? order.items.reduce((sum, item) => sum + pendingQuantity(item), 0) : 0;
    return { ...order, ...preparationStatus(order, pending) };
  }

  @Get()
  async getAll() {
    const orders = await this.prisma.order.findMany({
      include: {
        items: {
          include: {
            product: true,
            variant: true,
            supplyEvents: { orderBy: { createdAt: 'asc' } },
          },
        },
        customer: { select: adminCustomerSelect },
        address: true,
        payment: true,
        events: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
    return orders.map((order) => this.withPreparation(order));
  }

  @Get(':id')
  async getOne(@Param('id') id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: true,
            variant: true,
            supplyEvents: { orderBy: { createdAt: 'asc' } },
          },
        },
        customer: { select: adminCustomerSelect },
        address: true,
        payment: true,
        events: { orderBy: { createdAt: 'asc' } },
      },
    });
    return order && this.withPreparation(order);
  }

  @Patch(':id/tracking')
  async updateTracking(@Param('id') id: string, @Body() body: UpdateTrackingDto) {
    const order = await this.findPaidOrder(id);
    const next = {
      carrier: body.carrier || null,
      trackingCode: body.trackingCode || null,
      trackingUrl: body.trackingUrl || null,
    };
    const unchanged =
      order.carrier === next.carrier &&
      order.trackingCode === next.trackingCode &&
      order.trackingUrl === next.trackingUrl;

    if (!unchanged) {
      await this.prisma.$transaction(async (tx) => {
        const changed = await tx.order.updateMany({
          where: { id, updatedAt: order.updatedAt, payment: { is: { status: 'paid' } } },
          data: next,
        });
        if (changed.count !== 1) {
          throw new ConflictException('O pedido mudou enquanto você editava. Atualize a tela.');
        }
        await tx.orderEvent.create({
          data: {
            orderId: id,
            status: 'tracking',
            carrier: next.carrier,
            trackingCode: next.trackingCode,
          },
        });
      });
    }

    return this.prisma.order.findUnique({ where: { id } });
  }

  @Patch(':id/status/:status')
  updateStatus(@Param('id') id: string, @Param('status') status: string) {
    if (!['processing', 'shipped', 'delivered'].includes(status)) {
      throw new BadRequestException(
        'Financial order status can only be changed by the payment lifecycle',
      );
    }
    return this.applyLogisticsStatus(id, status);
  }

  private async findPaidOrder(id: string) {
    const order = await this.prisma.order.findUnique({
      where: { id },
      include: { payment: true },
    });
    if (!order) throw new NotFoundException('Pedido não encontrado');
    if (order.payment?.status !== 'paid') {
      throw new ConflictException(
        'Este pedido não tem pagamento confirmado e não pode avançar para preparo ou envio.',
      );
    }
    return order;
  }

  /** O envio só é liberado quando todas as peças estão separadas. */
  private async assertFullyAllocated(tx: Prisma.TransactionClient, orderId: string) {
    await lockOrder(tx, orderId);
    const items = await tx.orderItem.findMany({ where: { orderId } });
    const missing = items.reduce((sum, item) => sum + pendingQuantity(item), 0);
    if (missing > 0) {
      throw new ConflictException(
        `Faltam ${missing} peça(s) para separar. O envio é liberado quando o pedido estiver completo.`,
      );
    }
  }

  private async applyLogisticsStatus(id: string, status: string) {
    const order = await this.findPaidOrder(id);

    if (order.status !== status) {
      if (!LOGISTICS_TRANSITIONS[order.status]?.includes(status)) {
        throw new ConflictException(
          'Mudança de status não permitida para o status atual do pedido.',
        );
      }
      // Condicionado ao status lido: duas telas não sobrescrevem uma à outra.
      await this.prisma.$transaction(async (tx) => {
        if (status !== 'processing') await this.assertFullyAllocated(tx, id);
        const changed = await tx.order.updateMany({
          where: { id, status: order.status, payment: { is: { status: 'paid' } } },
          data: { status },
        });
        if (changed.count !== 1) {
          throw new ConflictException('O pedido mudou enquanto você editava. Atualize a tela.');
        }
        await tx.orderEvent.create({ data: { orderId: id, status } });
      });
    }

    return this.prisma.order.findUnique({ where: { id } });
  }
}
