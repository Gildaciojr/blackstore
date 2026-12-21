import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

export type ShippingQuote = {
  name: string;
  method: string;
  price: number;
  deadline: string;
};

/**
 * Regras oficiais de frete: usadas na cotação da loja e, novamente, no
 * checkout, para que o valor do pedido nunca venha do navegador.
 */
export async function quoteShipping(
  client: Pick<Prisma.TransactionClient, 'shippingRate'>,
  cep: string,
): Promise<ShippingQuote[]> {
  const normalizedCep = (cep || '').replace(/\D/g, '');

  if (normalizedCep.length !== 8) {
    throw new BadRequestException('CEP inválido');
  }

  const cepPrefix = normalizedCep.substring(0, 2);

  const rates = await client.shippingRate.findMany({
    where: {
      OR: [{ cepPrefix }, { cepPrefix: null }],
    },
    orderBy: [{ cepPrefix: 'desc' }, { price: 'asc' }],
  });

  // 🔥 FIX: Se o banco não achar regras para o CEP, retorna as opções fixas direto
  if (!rates.length) {
    return [
      {
        name: 'Padrão',
        method: 'standard',
        price: 29.9, // Ajuste para o valor que você deseja
        deadline: '7 a 14 dias',
      },
      {
        name: 'Expresso',
        method: 'express',
        price: 39.9, // Ajuste para o valor que você deseja
        deadline: '3 a 5 dias',
      },
    ];
  }

  return rates.map((rate) => ({
    name: rate.name,
    method: rate.method,
    price: Number(rate.price.toFixed(2)),
    deadline: `${rate.minDays}-${rate.maxDays} dias`,
  }));
}

/**
 * Devolve a opção oficial que corresponde exatamente à escolhida pelo cliente.
 * Método desconhecido ou valor, nome ou prazo diferentes recusam o pedido.
 */
export function matchShippingQuote(
  quotes: ShippingQuote[],
  chosen: {
    shippingMethod: string;
    shippingName: string;
    shippingPrice: number;
    shippingDeadline: string;
  },
): ShippingQuote {
  const sameMethod = quotes.filter((quote) => quote.method === chosen.shippingMethod);

  if (!sameMethod.length) {
    throw new BadRequestException(
      'Método de entrega indisponível para este endereço. Atualize a seleção de frete.',
    );
  }

  const match = sameMethod.find(
    (quote) =>
      Math.round(quote.price * 100) === Math.round(chosen.shippingPrice * 100) &&
      quote.name === chosen.shippingName &&
      quote.deadline === chosen.shippingDeadline,
  );

  if (!match) {
    throw new ConflictException(
      'O valor do frete mudou para este endereço. Atualize a seleção de frete e tente novamente.',
    );
  }

  if (!Number.isFinite(match.price) || match.price < 0) {
    throw new BadRequestException('Frete indisponível para este endereço');
  }

  return match;
}
