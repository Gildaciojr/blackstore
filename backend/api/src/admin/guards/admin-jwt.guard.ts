import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';

import { Request } from 'express';
import * as jwt from 'jsonwebtoken';

@Injectable()
export class AdminJwtGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();

    const auth = request.headers.authorization;

    const secret = process.env.ADMIN_JWT_SECRET;

    if (!auth?.startsWith('Bearer ') || !secret) {
      throw new UnauthorizedException();
    }

    const token = auth.slice('Bearer '.length).trim();

    try {
      const payload = jwt.verify(token, secret);

      /**
       * Somente tokens emitidos pelo login administrativo (role "admin").
       * Um token de cliente nunca concede acesso, mesmo com segredos iguais.
       */
      if (typeof payload === 'string' || payload.role !== 'admin') {
        throw new UnauthorizedException();
      }

      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
