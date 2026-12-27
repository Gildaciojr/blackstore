import { ServiceUnavailableException } from '@nestjs/common';
import { CommunityPhotoOrigin, CommunityPhotoStatus, Prisma } from '@prisma/client';
import { MAX_STORED_PHOTOS } from './community.rules';
import type { ProcessedPhoto } from './photo-processing';

/**
 * Vaga no espaço comum a todas as fotos, segurada até o fim da gravação. É sempre a última
 * trava de quem grava: depois da trava da cliente, no envio, ou da galeria, na publicação
 * pelo painel. Retirada e moderação não a usam.
 */
export async function reserveStorage(tx: Prisma.TransactionClient, full: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('community-storage', 0))`;
  // Conta só depois de ter a trava: a gravação anterior, de qualquer origem, já aparece.
  const stored = await tx.communityPhoto.count({ where: { files: { some: {} } } });
  if (stored >= MAX_STORED_PHOTOS) throw new ServiceUnavailableException(full);
}

/** Medidas e versões prontas para gravar junto com a foto. */
export const storedPhoto = ({ width, height, files }: ProcessedPhoto) => ({
  width,
  height,
  files: {
    create: files.map(({ variant, bytes }) => ({ variant, bytes: new Uint8Array(bytes) })),
  },
});

/**
 * Encerra a autorização: a foto sai da loja e os arquivos são apagados juntos. Quem chama já
 * travou a linha e conferiu que a autorização ainda valia.
 */
export async function revokePhoto(
  tx: Prisma.TransactionClient,
  photo: { id: string; status: CommunityPhotoStatus; origin: CommunityPhotoOrigin },
  removedBy: 'customer' | 'admin',
) {
  const now = new Date();
  const open =
    photo.status === CommunityPhotoStatus.PENDING || photo.status === CommunityPhotoStatus.APPROVED;
  await tx.communityPhotoFile.deleteMany({ where: { photoId: photo.id } });
  await tx.communityPhoto.update({
    where: { id: photo.id },
    data: {
      consentRevokedAt: now,
      featured: false,
      instagram: null,
      // Sem conta ligada à foto, o nome seria o único dado pessoal restante.
      ...(photo.origin === CommunityPhotoOrigin.ADMIN && { publicName: null }),
      // Recusada ou retirada pela loja mantém a situação; só a autorização e os arquivos saem.
      ...(open && {
        status: CommunityPhotoStatus.REMOVED,
        activeItemId: null,
        removedAt: now,
        removedBy,
      }),
    },
  });
}
