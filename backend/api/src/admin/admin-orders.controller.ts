import {
  BadRequestException,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { LOGISTICS_TRANSITIONS } from './order-status';
import { PrismaService } from '../prisma/prisma.service';
import { AdminJwtGuard } from './guards/admin-jwt.guard';
import { adminCustomerSelect } from './admin-customer.select';

@Controller('admin/orders')
@UseGuards(AdminJwtGuard)
export class AdminOrdersController {
  constructor(private prisma: PrismaService) {}

  @Get()
  getAll() {
    return this.prisma.order.findMany({
      include: {
        items: {
          include: {
            product: true,
            variant: true,
          },
        },
        customer: { select: adminCustomerSelect },
        address: true,
        payment: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  @Get(':id')
  getOne(@Param('id') id: string) {
    return this.prisma.order.findUnique({
      where: { id },
      include: {
        items: {
          include: {
            product: true,
            variant: true,
          },
        },
        customer: { select: adminCustomerSelect },
        address: true,
        payment: true,
      },
    });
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

  private async applyLogisticsStatus(id: string, status: string) {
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

    if (order.status !== status) {
      if (!LOGISTICS_TRANSITIONS[order.status]?.includes(status)) {
        throw new ConflictException(
          'Mudança de status não permitida para o status atual do pedido.',
        );
      }
      // Condicionado ao status lido: duas telas não sobrescrevem uma à outra.
      const changed = await this.prisma.order.updateMany({
        where: { id, status: order.status, payment: { is: { status: 'paid' } } },
        data: { status },
      });
      if (changed.count !== 1) {
        throw new ConflictException('O pedido mudou enquanto você editava. Atualize a tela.');
      }
    }

    return this.prisma.order.findUnique({ where: { id } });
  }
}
