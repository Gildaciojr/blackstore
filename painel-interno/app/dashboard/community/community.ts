export type PhotoStatus = "PENDING" | "APPROVED" | "REJECTED" | "REMOVED";

export type Summary = {
  enabled: boolean;
  counts: Record<PhotoStatus, number>;
  oldestPendingAt: string | null;
  storage: { photos: number; limit: number; bytes: number };
};

export type CommunityPhoto = {
  id: string;
  status: PhotoStatus;
  publicName: string | null;
  consentVersion: string;
  consentAt: string;
  consentRevokedAt: string | null;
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
  customer: { id: string; name: string; surname: string };
  hasImage: boolean;
  product: { id: string; name: string; image: string; slug: string; active: boolean };
  size: string | null;
  quantity: number;
  order: { id: string; createdAt: string; status: string };
  verified: boolean;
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

export const customerName = ({ customer }: CommunityPhoto) =>
  `${customer.name} ${customer.surname}`.trim();
