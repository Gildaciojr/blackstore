import { CommunityPhotoOrigin, CommunityPhotoStatus, Prisma } from '@prisma/client';

/**
 * Publicada e com autorização vigente. A foto de cliente depende também de a compra continuar
 * paga e entregue; a adicionada pela administração não tem compra.
 */
export const PUBLIC_PHOTO = {
  status: CommunityPhotoStatus.APPROVED,
  consentRevokedAt: null,
  OR: [
    { origin: CommunityPhotoOrigin.ADMIN },
    {
      origin: CommunityPhotoOrigin.CUSTOMER,
      orderItem: { is: { order: { status: 'delivered', payment: { is: { status: 'paid' } } } } },
    },
  ],
} satisfies Prisma.CommunityPhotoWhereInput;

/** Destacadas primeiro; em cada grupo, a ordem escolhida no painel. */
export const GALLERY_ORDER = [
  { featured: 'desc' },
  { position: 'asc' },
  { id: 'asc' },
] satisfies Prisma.CommunityPhotoOrderByWithRelationInput[];

/**
 * Versão do formato da galeria pública. A loja da Fase 10.7 não informa nenhuma e trata toda
 * foto como compra verificada: ela só recebe fotos de clientes, no formato que conhece.
 */
export const GALLERY_VERSION = '2';
