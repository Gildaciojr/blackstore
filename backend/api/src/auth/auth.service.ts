import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import * as bcrypt from 'bcrypt';
import * as jwt from 'jsonwebtoken';

@Injectable()
export class AuthService {
  constructor(private prisma: PrismaService) {}

  /**
   * E-mail não diferencia maiúsculas de minúsculas. O endereço exato tem
   * prioridade; sem ele, só vale uma conta que seja a única correspondente.
   */
  private async findByEmail(email: string) {
    const exact = await this.prisma.customer.findUnique({ where: { email } });
    if (exact) return { user: exact, taken: true };

    const candidates = await this.prisma.customer.findMany({
      where: { email: { equals: email, mode: 'insensitive' } },
    });
    // O filtro em memória evita que "_" ou "%" funcionem como curingas na busca.
    const matches = candidates.filter(
      (candidate) => candidate.email.toLowerCase() === email.toLowerCase(),
    );

    return { user: matches.length === 1 ? matches[0] : null, taken: matches.length > 0 };
  }

  async register(data: RegisterDto) {
    /**
     * verificar se email já existe
     */
    const { taken } = await this.findByEmail(data.email);

    if (taken) {
      throw new BadRequestException('Email já cadastrado');
    }

    const hash = await bcrypt.hash(data.password, 10);

    const user = await this.prisma.customer.create({
      data: {
        name: data.name,
        surname: data.surname,
        email: data.email,
        phone: data.phone?.replace(/\D/g, '') || null,
        password: hash,
      },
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

    return user;
  }

  async login(data: LoginDto) {
    const { user } = await this.findByEmail(data.email);

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(data.password, user.password);

    if (!valid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    /**
     * garantir que existe JWT_SECRET
     */
    if (!process.env.JWT_SECRET) {
      throw new Error('JWT_SECRET não definido no .env');
    }

    const token = jwt.sign({ userId: user.id, v: user.sessionVersion }, process.env.JWT_SECRET, {
      expiresIn: '7d',
    });

    return {
      token,
      user: {
        id: user.id,
        name: user.name,
        surname: user.surname,
        email: user.email,
      },
    };
  }
}
