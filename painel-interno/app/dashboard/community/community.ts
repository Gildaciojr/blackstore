export type PhotoStatus = "PENDING" | "APPROVED" | "REJECTED" | "REMOVED";

export type Summary = {
  enabled: boolean;
  /** Texto que o administrador confirma ao publicar ou ao mostrar nome e Instagram. */
  consent: { version: string; text: string };
  counts: Record<PhotoStatus, number>;
  oldestPendingAt: string | null;
  /** Seleção atual da Home. `last` sai quando outra foto entra; nula enquanto há lugar. */
  home: { limit: number; featured: number; last: { id: string; name: string | null } | null };
  storage: { photos: number; limit: number; bytes: number };
};

export type CommunityPhoto = {
  id: string;
  /** Enviada pela cliente, com compra, ou adicionada pela administração. */
  origin: "CUSTOMER" | "ADMIN";
  status: PhotoStatus;
  publicName: string | null;
  instagram: string | null;
  consentVersion: string | null;
  consentAt: string | null;
  consentRevokedAt: string | null;
  adminConsentVersion: string | null;
  adminConsentAt: string | null;
  adminConsentBy: string | null;
  width: number;
  height: number;
  featured: boolean;
  rejectionReason: string | null;
  moderationNote: string | null;
  moderatedAt: string | null;
  publishedAt: string | null;
  removedAt: string | null;
  removedBy: string | null;
  createdAt: string;
  customer: { id: string; name: string; surname: string } | null;
  hasImage: boolean;
  product: { id: string; name: string; image: string; slug: string; active: boolean } | null;
  size: string | null;
  quantity: number | null;
  order: { id: string; createdAt: string; status: string } | null;
  verified: boolean;
  /** Está entre as fotos que a Home mostra agora. */
  onHome: boolean;
};

export type PhotoPage = { items: CommunityPhoto[]; total: number; page: number; pages: number };

export const SUMMARY = "/admin/community/summary";
export const photosPath = (status: PhotoStatus, page: number) =>
  `/admin/community/photos?status=${status}&page=${page}`;

export const TABS: { status: PhotoStatus; label: string; empty: string }[] = [
  { status: "PENDING", label: "Pendentes", empty: "Nenhuma foto esperando análise" },
  { status: "APPROVED", label: "Publicadas", empty: "Nenhuma foto publicada" },
  { status: "REJECTED", label: "Recusadas", empty: "Nenhuma foto recusada" },
  { status: "REMOVED", label: "Retiradas", empty: "Nenhuma foto retirada" },
];

/** Os mesmos motivos aceitos pela API. A cliente lê uma versão gentil de cada um. */
export const REJECTION_REASONS: Record<string, string> = {
  quality: "Foto escura, tremida ou com pouca definição",
  "product-not-visible": "A peça comprada não aparece bem",
  "other-person": "Dúvida sobre a autorização de quem aparece",
  inappropriate: "Conteúdo inadequado para a galeria",
  "personal-data": "Mostra dados pessoais",
  other: "Outro motivo",
};

export const day = (value: string) => new Date(value).toLocaleDateString("pt-BR");

export const megabytes = (bytes: number) =>
  `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;

export const personName = ({ customer, publicName }: CommunityPhoto) =>
  customer ? `${customer.name} ${customer.surname}`.trim() : (publicName ?? "Sem nome");

export const ORIGIN: Record<CommunityPhoto["origin"], string> = {
  CUSTOMER: "Enviada pela cliente",
  ADMIN: "Adicionada pela administração",
};

/** Foto de cliente depende de a compra continuar paga e entregue; a administrativa, não. */
export const inStore = (photo: CommunityPhoto) => photo.origin === "ADMIN" || photo.verified;

/** Quem deixa a Home, para o administrador decidir sabendo. */
export const leavingText = ({ last }: Summary["home"]) =>
  last
    ? `A última da seleção, ${last.name ? `de ${last.name}` : "sem nome"}, sai da Home, mas continua publicada e com o destaque que tiver.`
    : "Nenhuma outra foto sai da Home.";

/* ===== dados exibidos na loja, com as mesmas regras da API ===== */

const INSTAGRAM_USER = /^(?!.*\.\.)[a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?$/;
const PERSON_NAME = /^\p{L}[\p{L}\p{M}]*(?:(?:\. ?|[ '’-])[\p{L}\p{M}]+)*\.?$/u;
export const MAX_NAME = 60;

export const cleanName = (value: string) => value.replace(/\s+/g, " ").trim();
export const cleanInstagram = (value: string) => value.trim().replace(/^@/, "").toLowerCase();

export const nameError = (name: string) =>
  !name || PERSON_NAME.test(name) ? null : "Escreva só o nome, sem números, e-mail ou endereço.";
export const instagramError = (user: string) =>
  !user || INSTAGRAM_USER.test(user)
    ? null
    : "Escreva só o usuário, como @nome.sobrenome, sem endereço de site.";
