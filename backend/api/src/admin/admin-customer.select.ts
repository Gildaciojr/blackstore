import type { Prisma } from '@prisma/client';

/**
 * Campos do cliente que o painel pode receber. Lista explícita: a senha (hash)
 * e qualquer campo novo ficam de fora até serem incluídos aqui.
 */
export const adminCustomerSelect = {
  id: true,
  name: true,
  surname: true,
  email: true,
  phone: true,
  cpf: true,
  createdAt: true,
} satisfies Prisma.CustomerSelect;
