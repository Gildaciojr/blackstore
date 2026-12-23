import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { CustomerJwtGuard, type CustomerRequest } from './customer-jwt.guard';
import type { PrismaService } from '../prisma/prisma.service';

describe('CustomerJwtGuard', () => {
  const originalJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalJwtSecret === undefined) {
      delete process.env.JWT_SECRET;
    } else {
      process.env.JWT_SECRET = originalJwtSecret;
    }
  });

  const guardFor = (account: { sessionVersion: number } | null) =>
    new CustomerJwtGuard({
      customer: { findUnique: () => Promise.resolve(account) },
    } as unknown as PrismaService);

  function contextFor(request: Partial<CustomerRequest>) {
    return {
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    } as ExecutionContext;
  }

  it('reuses the existing JWT_SECRET and userId payload', async () => {
    process.env.JWT_SECRET = 'phase-a-jwt-secret';
    const token = jwt.sign({ userId: 'customer-a' }, process.env.JWT_SECRET);
    const request = { headers: { authorization: `Bearer ${token}` } } as CustomerRequest;

    await expect(guardFor({ sessionVersion: 0 }).canActivate(contextFor(request))).resolves.toBe(
      true,
    );
    expect(request.customer).toEqual({ id: 'customer-a' });
  });

  it('rejects a token without the existing userId claim', async () => {
    process.env.JWT_SECRET = 'phase-a-jwt-secret';
    const token = jwt.sign({ sub: 'customer-a' }, process.env.JWT_SECRET);
    const request = { headers: { authorization: `Bearer ${token}` } } as CustomerRequest;

    await expect(guardFor({ sessionVersion: 0 }).canActivate(contextFor(request))).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it.each([
    ['de antes da redefinição de senha', undefined, { sessionVersion: 1 }],
    ['de versão antiga', 1, { sessionVersion: 2 }],
    ['de conta que não existe', 0, null],
  ])('recusa token %s', async (_name, v, account) => {
    process.env.JWT_SECRET = 'phase-a-jwt-secret';
    const token = jwt.sign({ userId: 'customer-a', v }, process.env.JWT_SECRET);
    const request = { headers: { authorization: `Bearer ${token}` } } as CustomerRequest;

    await expect(guardFor(account).canActivate(contextFor(request))).rejects.toThrow(
      UnauthorizedException,
    );
  });
});
