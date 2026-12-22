import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';

type Row = { id: string; name: string; surname: string; email: string; password: string };

function serviceWith(rows: Row[]) {
  const create = jest.fn().mockResolvedValue({ id: 'novo' });
  const prisma = {
    customer: {
      findUnique: ({ where }: { where: { email: string } }) =>
        Promise.resolve(rows.find((row) => row.email === where.email) ?? null),
      // Imita o ILIKE, em que "_" casa com qualquer caractere.
      findMany: ({ where }: { where: { email: { equals: string } } }) => {
        const pattern = new RegExp(`^${where.email.equals.replace(/_/g, '.')}$`, 'i');
        return Promise.resolve(rows.filter((row) => pattern.test(row.email)));
      },
      create,
    },
  };

  return { service: new AuthService(prisma as unknown as PrismaService), create };
}

const password = 'senha-ficticia';
const hash = bcrypt.hashSync(password, 4);
const row = (id: string, email: string): Row => ({
  id,
  email,
  name: 'Cliente',
  surname: 'Teste',
  password: hash,
});

describe('AuthService: e-mail sem diferenciar maiúsculas', () => {
  const previousSecret = process.env.JWT_SECRET;
  beforeAll(() => {
    process.env.JWT_SECRET = 'segredo-somente-de-teste';
  });
  afterAll(() => {
    process.env.JWT_SECRET = previousSecret;
  });

  it('entra com o e-mail digitado em outra caixa', async () => {
    const { service } = serviceWith([row('1', 'Maria@Example.com')]);

    const result = await service.login({ email: 'maria@example.com', password });

    expect(result.user.id).toBe('1');
  });

  it('prefere a conta de endereço exato quando há duas antigas', async () => {
    const { service } = serviceWith([row('1', 'ana@example.com'), row('2', 'Ana@example.com')]);

    const result = await service.login({ email: 'Ana@example.com', password });

    expect(result.user.id).toBe('2');
  });

  it('não escolhe uma conta quando a correspondência é ambígua', async () => {
    const { service } = serviceWith([row('1', 'ana@example.com'), row('2', 'Ana@example.com')]);

    await expect(service.login({ email: 'ANA@example.com', password })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('não trata "_" como curinga', async () => {
    const { service } = serviceWith([row('1', 'joaoxsilva@example.com')]);

    await expect(
      service.login({ email: 'joao_silva@example.com', password }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('recusa cadastro que só muda a caixa de um e-mail existente', async () => {
    const { service, create } = serviceWith([row('1', 'maria@example.com')]);

    await expect(
      service.register({
        name: 'Maria',
        surname: 'Teste',
        email: 'MARIA@example.com',
        password,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(create).not.toHaveBeenCalled();
  });
});
