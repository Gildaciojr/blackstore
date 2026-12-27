/** Regras da Comunidade em um só lugar: limites, versões das fotos e o texto autorizado. */

/** Mude a versão sempre que o texto mudar: cada foto guarda a versão que a cliente aceitou. */
export const CONSENT = {
  version: '2026-12-27-r2',
  text:
    'Autorizo a BLACKSTORE a publicar esta fotografia, depois de aprovada, somente na Comunidade ' +
    'do site da loja. A foto mostra apenas pessoas adultas: eu ou quem me autorizou a ' +
    'publicá-la. Esta autorização não vale para anúncios pagos, redes sociais ou campanhas ' +
    'externas, e posso retirá-la quando quiser em Minha conta, na página Meus looks.',
} as const;

/** Confirmação de quem publica pelo painel. Não substitui nem imita a autorização da cliente. */
export const ADMIN_CONSENT = {
  version: 'admin-2026-12-27-r1',
  text:
    'Confirmo que a pessoa fotografada é adulta e autorizou a BLACKSTORE a publicar esta ' +
    'fotografia na Comunidade do site da loja, inclusive com o nome e o Instagram, quando ' +
    'informados aqui. Ela pode retirar a autorização quando quiser, e nesse caso a foto será ' +
    'apagada.',
} as const;

export const MAX_PHOTO_BYTES = 8 * 1024 * 1024;

/** Largura de cada versão guardada. O original nunca é gravado. */
export const PHOTO_VARIANTS = { small: 320, medium: 640, large: 1280 } as const;
export type PhotoVariant = keyof typeof PHOTO_VARIANTS;

export const isPhotoVariant = (value: string): value is PhotoVariant =>
  Object.hasOwn(PHOTO_VARIANTS, value);

/** Quantas fotos a galeria pública recebe por visita. */
export const PUBLIC_LIMIT = 24;

/** Envios por item somando recusas e retiradas; evita um ciclo sem fim de reenvios. */
export const MAX_PER_ITEM = 5;
export const MAX_PER_DAY = 10;

/** Teto de fotos guardadas, para o banco e o backup não crescerem sem controle. */
export const MAX_STORED_PHOTOS = 1500;

/** Prazo em que uma foto recusada ou retirada pela loja ainda pode ser conferida no painel. */
export const CLOSED_PHOTO_DAYS = 30;

export const MAX_NAME = 60;

/** Um usuário do Instagram, já sem o @: letras, números, ponto e sublinhado. */
export const INSTAGRAM_USER = /^(?!.*\.\.)[a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?$/;

/** Letras e a pontuação de nomes. Telefone, e-mail e endereço de site ficam de fora. */
export const PERSON_NAME = /^\p{L}[\p{L}\p{M}]*(?:(?:\. ?|[ '’-])[\p{L}\p{M}]+)*\.?$/u;

export const REJECTION_REASONS = [
  'quality',
  'product-not-visible',
  'other-person',
  'inappropriate',
  'personal-data',
  'other',
] as const;
export type RejectionReason = (typeof REJECTION_REASONS)[number];
