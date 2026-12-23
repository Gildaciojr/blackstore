import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import * as jwt from 'jsonwebtoken';
import { PrismaService } from '../prisma/prisma.service';

export type AuthenticatedCustomer = {
  id: string;
};

export type CustomerRequest = Request & {
  customer?: AuthenticatedCustomer;
};

type CustomerJwtPayload = jwt.JwtPayload & {
  userId?: unknown;
  v?: unknown;
};

@Injectable()
export class CustomerJwtGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<CustomerRequest>();
    const authorization = request.headers.authorization;
    const secret = process.env.JWT_SECRET;

    if (!authorization?.startsWith('Bearer ') || !secret) {
      throw new UnauthorizedException();
    }

    const token = authorization.slice('Bearer '.length).trim();

    if (!token) {
      throw new UnauthorizedException();
    }

    let payload: CustomerJwtPayload;
    try {
      payload = jwt.verify(token, secret) as CustomerJwtPayload;
    } catch {
      throw new UnauthorizedException();
    }

    const { userId } = payload;
    if (typeof userId !== 'string' || !userId) {
      throw new UnauthorizedException();
    }

    // Tokens emitidos antes desta versão não têm "v" e equivalem à versão zero.
    // Uma falha do banco vira erro 500, e não 401: o cliente não perde a sessão por isso.
    const account = await this.prisma.customer.findUnique({
      where: { id: userId },
      select: { sessionVersion: true },
    });
    if (!account || account.sessionVersion !== (payload.v ?? 0)) {
      throw new UnauthorizedException();
    }

    request.customer = { id: userId };
    return true;
  }
}
