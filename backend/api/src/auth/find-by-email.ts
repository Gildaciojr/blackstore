import type { PrismaService } from '../prisma/prisma.service';

/**
 * E-mail não diferencia maiúsculas de minúsculas. O endereço exato tem
 * prioridade; sem ele, só vale uma conta que seja a única correspondente.
 */
export async function findCustomerByEmail(prisma: PrismaService, email: string) {
  const exact = await prisma.customer.findUnique({ where: { email } });
  if (exact) return { user: exact, taken: true };

  const candidates = await prisma.customer.findMany({
    where: { email: { equals: email, mode: 'insensitive' } },
  });
  // O filtro em memória evita que "_" ou "%" funcionem como curingas na busca.
  const matches = candidates.filter(
    (candidate) => candidate.email.toLowerCase() === email.toLowerCase(),
  );

  return { user: matches.length === 1 ? matches[0] : null, taken: matches.length > 0 };
}
