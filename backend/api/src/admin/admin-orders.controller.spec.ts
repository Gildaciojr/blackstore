import { describe, expect, it, jest } from '@jest/globals';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';

import type { PrismaService } from '../prisma/prisma.service';

import { AdminOrdersController } from './admin-orders.controller';

describe('AdminOrdersController Phase C lifecycle protection', () => {
  function harness(status: string, paymentStatus: string | null, changed = 1) {
    const order = {
      id: 'order-1',
      status,
      payment: paymentStatus ? { status: paymentStatus } : null,
    };
    const prisma = {
      orderEvent: { create: jest.fn<(input: unknown) => Promise<unknown>>(async () => ({})) },
      $transaction: jest.fn(async (...args: unknown[]) =>
        (args[0] as (tx: unknown) => Promise<unknown>)(prisma),
      ),
      $queryRaw: jest.fn(async () => []),
      orderItem: { findMany: jest.fn(async () => []) },
      order: {
        findUnique: jest.fn(async () => order),
        updateMany: jest.fn(async () => ({ count: changed })),
      },
    };
    return {
      prisma,
      controller: new AdminOrdersController(prisma as unknown as PrismaService),
    };
  }

  it.each(['paid', 'canceled', 'failed', 'pending'])(
    'blocks direct financial status %s',
    (status) => {
      const { controller } = harness('paid', 'paid');
      expect(() => controller.updateStatus('order-1', status)).toThrow(BadRequestException);
    },
  );

  it.each([
    ['paid', 'processing'],
    ['paid', 'shipped'],
    ['processing', 'shipped'],
    ['shipped', 'delivered'],
    ['shipped', 'processing'],
    ['delivered', 'shipped'],
  ])('allows logistical status %s -> %s', async (current, next) => {
    const { controller, prisma } = harness(current, 'paid');
    await expect(controller.updateStatus('order-1', next)).resolves.toMatchObject({
      id: 'order-1',
    });
    expect(prisma.order.updateMany).toHaveBeenCalledTimes(1);
    expect(prisma.orderEvent.create).toHaveBeenCalledWith({
      data: { orderId: 'order-1', status: next },
    });
  });

  it.each([null, 'pending', 'processing', 'failed'])(
    'never ships an order whose payment is %s',
    async (paymentStatus) => {
      const { controller, prisma } = harness('pending', paymentStatus);
      for (const next of ['processing', 'shipped', 'delivered']) {
        await expect(controller.updateStatus('order-1', next)).rejects.toBeInstanceOf(
          ConflictException,
        );
      }
      expect(prisma.order.updateMany).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['paid', 'delivered'],
    ['processing', 'delivered'],
    ['canceled', 'shipped'],
  ])('rejects the jump %s -> %s', async (current, next) => {
    const { controller } = harness(current, 'paid');
    await expect(controller.updateStatus('order-1', next)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('rejects a concurrent change and an unknown order', async () => {
    const stale = harness('paid', 'paid', 0);
    await expect(stale.controller.updateStatus('order-1', 'shipped')).rejects.toBeInstanceOf(
      ConflictException,
    );
    const missing = harness('paid', 'paid');
    missing.prisma.order.findUnique.mockResolvedValue(null as never);
    await expect(missing.controller.updateStatus('order-1', 'shipped')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
