/** Comunidade: leitura da galeria pública e envio de fotos pela cliente. */
import { AccountChanged, accountFetch, accountToken } from "@/lib/account";
import { API_URL } from "@/lib/api";
import { expireSession } from "@/lib/session";

export type GalleryPhoto = {
  id: string;
  width: number;
  height: number;
  /** Nome que a cliente autorizou; nulo quando ela preferiu não aparecer. */
  author: string | null;
  /** Usuário do Instagram, sem o @, quando a exibição foi autorizada. */
  instagram: string | null;
  /** Enviada por quem comprou e recebeu a peça. */
  verified: boolean;
  /** Sem endereço quando a peça não está à venda; nulo quando a foto não tem produto. */
  product: { name: string; slug: string | null } | null;
};

/**
 * Endereço da galeria, o mesmo na primeira exibição e nas atualizações. A versão pede as fotos
 * das duas origens; sem ela, a API responde só com compras verificadas, como a loja anterior
 * espera.
 */
export const GALLERY_PATH = "/community?v=2";

export type Gallery = { enabled: boolean; photos: GalleryPhoto[] };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** O mesmo formato que a API aceita: nada além de um usuário vira endereço. */
const INSTAGRAM_USER = /^(?!.*\.\.)[a-z0-9_](?:[a-z0-9._]{0,28}[a-z0-9_])?$/;

export const instagramUrl = (user: string) => `https://www.instagram.com/${encodeURIComponent(user)}/`;

function parsePhoto(value: unknown): GalleryPhoto[] {
  if (!isRecord(value)) return [];
  const { id, width, height, author, instagram, verified } = value;
  if (typeof id !== "string") return [];
  const product =
    isRecord(value.product) && typeof value.product.name === "string"
      ? { name: value.product.name, slug: value.product.slug }
      : null;
  if (typeof width !== "number" || typeof height !== "number" || width <= 0 || height <= 0) {
    return [];
  }
  return [
    {
      id,
      width,
      height,
      author: typeof author === "string" && author ? author : null,
      instagram:
        typeof instagram === "string" && INSTAGRAM_USER.test(instagram) ? instagram : null,
      // Só a confirmação explícita da API produz o selo.
      verified: verified === true,
      product: product && {
        name: product.name,
        slug: typeof product.slug === "string" && product.slug ? product.slug : null,
      },
    },
  ];
}

/** Foto malformada fica de fora sem derrubar as demais. */
export function parseGallery(value: unknown): Gallery | null {
  if (!isRecord(value) || !Array.isArray(value.photos)) return null;
  return {
    enabled: value.enabled !== false,
    photos: value.photos.flatMap((item: unknown) => parsePhoto(item)),
  };
}

export type PhotoSize = "small" | "medium" | "large";

const WIDTHS: Record<PhotoSize, number> = { small: 320, medium: 640, large: 1280 };

/**
 * Direto da API, sem o redimensionador da loja: ele guardaria uma cópia por 30 dias, e uma
 * foto retirada precisa sumir na hora. As três versões já vêm prontas e leves.
 */
const photoUrl = (id: string, size: PhotoSize, version: number) =>
  // Depois de uma falha o endereço muda: uma cópia ruim guardada no aparelho não é reaproveitada.
  `${API_URL}/community/photos/${id}/${size}${version ? `?r=${version}` : ""}`;

const photoSources = (photo: GalleryPhoto, sizes: PhotoSize[], version: number) =>
  sizes
    .map((size) => `${photoUrl(photo.id, size, version)} ${Math.min(WIDTHS[size], photo.width)}w`)
    // Foto original pequena: versões da mesma largura não se repetem.
    .filter((entry, index, all) => {
      const width = entry.split(" ")[1];
      return all.findIndex((other) => other.split(" ")[1] === width) === index;
    })
    .join(", ");

/** `card` é a foto da galeria; `large`, a ampliada. Uma pode falhar sem a outra. */
export type PhotoView = "card" | "large";

/** Endereços da foto. `version` aumenta a cada recuperação depois de uma falha. */
export const photoImage = (photo: GalleryPhoto, view: PhotoView, version: number) =>
  view === "card"
    ? {
        src: photoUrl(photo.id, "medium", version),
        srcSet: photoSources(photo, ["small", "medium"], version),
      }
    : {
        src: photoUrl(photo.id, "large", version),
        srcSet: photoSources(photo, ["medium", "large"], version),
      };

export const photoAlt = (photo: GalleryPhoto) =>
  photo.product
    ? `${photo.author ?? (photo.verified ? "Cliente BLACKSTORE" : "Look da Comunidade")} usando ${photo.product.name}`
    : photo.author
      ? `Look de ${photo.author}`
      : "Look da Comunidade BLACKSTORE";

/* ===== área da cliente ===== */

export type ShareItem = {
  id: string;
  size: string | null;
  orderId: string;
  orderedAt: string;
  product: { name: string; image: string };
  state: "available" | "sent" | "limit";
};

export type MyPhoto = {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "REMOVED";
  orderItemId: string;
  orderId: string;
  publicName: string | null;
  instagram: string | null;
  rejectionReason: string | null;
  moderationNote: string | null;
  removedByStore: boolean;
  revoked: boolean;
  hasImage: boolean;
  createdAt: string;
  product: { name: string; size: string | null };
};

export type MyCommunity = {
  enabled: boolean;
  consent: { version: string; text: string };
  items: ShareItem[];
  /** Último item recebido, quando ainda há compras mais antigas. */
  itemsNext: string | null;
  photos: MyPhoto[];
  photosNext: string | null;
};

export const fetchCommunity = (customerId: string, leaving: AbortSignal) =>
  accountFetch<MyCommunity>(customerId, "/community/mine", { leaving });

/** Continuação da lista de compras, ou as peças de um pedido pelo código. */
export const fetchItems = (
  customerId: string,
  query: { after: string } | { code: string },
  leaving: AbortSignal,
) =>
  accountFetch<{ items: ShareItem[]; next: string | null }>(
    customerId,
    `/community/mine/items?${new URLSearchParams({ ...query })}`,
    { leaving },
  );

export const fetchPhotos = (customerId: string, after: string, leaving: AbortSignal) =>
  accountFetch<{ photos: MyPhoto[]; next: string | null }>(
    customerId,
    `/community/mine/photos?${new URLSearchParams({ after })}`,
    { leaving },
  );

export const withdrawPhoto = (customerId: string, id: string) =>
  accountFetch<MyPhoto>(customerId, `/community/mine/${id}`, { method: "DELETE" });

/** Junta uma parte nova ao que já está na tela; o registro mais recente vale. */
export function mergeById<T extends { id: string }>(known: T[], incoming: T[]): T[] {
  const updated = new Map(incoming.map((item) => [item.id, item]));
  const kept = known.map((item) => updated.get(item.id) ?? item);
  const ids = new Set(known.map(({ id }) => id));
  return [...kept, ...incoming.filter(({ id }) => !ids.has(id))];
}

export const orderCode = (orderId: string) => `#${orderId.slice(0, 8)}`;

export const LOOKS_PATH = "/account/looks";

/** O que a cliente lê quando a foto não foi aprovada. */
export const REJECTION_TEXT: Record<string, string> = {
  quality: "A foto ficou escura, tremida ou com pouca definição.",
  "product-not-visible": "A peça comprada não aparece bem na foto.",
  "other-person": "Não foi possível confirmar que todas as pessoas autorizaram a publicação.",
  inappropriate: "O conteúdo não combina com a galeria da loja.",
  "personal-data": "A foto mostra dados pessoais, como documento, endereço ou placa.",
  other: "A foto não atendeu aos critérios da galeria.",
};

/* ===== preparo e envio da foto ===== */

const ACCEPTED = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
/** O que o seletor oferece. Pedindo JPEG, o iPhone já converte as fotos em HEIC sozinho. */
export const PICKER_TYPES = "image/jpeg,image/png,image/webp";

const MAX_SOURCE_BYTES = 40 * 1024 * 1024;
/** Uma foto de 48 MP já ocupa perto de 200 MB aberta; acima disso o celular pode fechar a aba. */
const MAX_SOURCE_PIXELS = 64_000_000;
/** Limite final do arquivo enviado: com os outros campos, o envio fica abaixo de 1 MB. */
export const UPLOAD_BYTES = 900 * 1024;
/** Segunda chance quando o servidor recusa o tamanho ou a rede não sustenta o envio. */
export const LIGHT_UPLOAD_BYTES = 450 * 1024;
const MIN_SIDE = 480;
const MAX_RATIO = 2.4;
const SIDES = [1800, 1500, 1280, 1160];
const QUALITIES = [0.88, 0.8, 0.7];

const UNREADABLE =
  "Este aparelho não conseguiu abrir a foto. Escolha uma imagem em JPEG, PNG ou WebP.";
const HEIC_UNREADABLE =
  "Esta foto está em HEIC, um formato do iPhone que este aparelho não abre. No iPhone, escolha a foto por aqui, que ele converte sozinho, ou use Ajustes > Câmera > Formatos > Mais compatível e tire outra. No computador, salve a foto em JPEG antes de enviar.";

/** Alguns aparelhos não informam o tipo; o começo do arquivo informa. */
async function isHeic(file: Blob) {
  if (/^image\/hei[cf]/.test(file.type)) return true;
  const head = new Uint8Array(await file.slice(4, 12).arrayBuffer());
  return /^ftyp(hei|hev|mif1|msf1)/.test(String.fromCharCode(...head));
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/**
 * Reduz a foto no próprio aparelho: o envio fica rápido e a localização gravada pela câmera
 * nem chega a sair dele. O resultado nunca passa de `limit`; primeiro cai um pouco a
 * qualidade, depois o tamanho. A API confere e regrava tudo de novo, sem confiar neste passo.
 */
export async function preparePhoto(file: Blob, limit = UPLOAD_BYTES): Promise<Blob> {
  const heic = await isHeic(file);
  if (file.type && !heic && !ACCEPTED.includes(file.type)) {
    throw new Error("Formato não aceito. Escolha uma foto em JPEG, PNG ou WebP.");
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error("O arquivo é grande demais. Escolha uma foto de até 40 MB.");
  }

  const url = URL.createObjectURL(file);
  const canvas = document.createElement("canvas");
  const image = new Image();
  try {
    const refuse = () => new Error(heic ? HEIC_UNREADABLE : UNREADABLE);
    // Primeiro só as medidas: abrir os pixels de uma foto gigante derrubaria a aba.
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(refuse());
      image.src = url;
    });
    // Já com a orientação da câmera aplicada, aqui e no desenho.
    const { naturalWidth: width, naturalHeight: height } = image;
    if (width * height > MAX_SOURCE_PIXELS) {
      throw new Error(
        "A foto tem resolução alta demais para este envio. Escolha uma de até 64 megapixels.",
      );
    }
    if (Math.min(width, height) < MIN_SIDE) {
      throw new Error(
        `A foto é pequena demais. Escolha uma com pelo menos ${MIN_SIDE} pixels em cada lado.`,
      );
    }
    if (Math.max(width, height) / Math.min(width, height) > MAX_RATIO) {
      throw new Error("A foto é estreita demais para a galeria. Escolha outra.");
    }
    await image.decode().catch(() => {
      throw refuse();
    });

    const context = canvas.getContext("2d");
    if (!context) throw new Error(UNREADABLE);
    for (const side of SIDES) {
      const scale = Math.min(1, side / Math.max(width, height));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.imageSmoothingQuality = "high";
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of side === SIDES[SIDES.length - 1] ? [...QUALITIES, 0.5, 0.3] : QUALITIES) {
        const result = await toJpeg(canvas, quality);
        if (!result) throw new Error(UNREADABLE);
        if (result.size <= limit) return result;
      }
    }
    throw new Error("Não foi possível deixar esta foto leve o bastante. Escolha outra.");
  } finally {
    image.onload = null;
    image.onerror = null;
    image.removeAttribute("src");
    URL.revokeObjectURL(url);
    // O Safari só devolve a memória do canvas quando ele encolhe.
    canvas.width = 0;
    canvas.height = 0;
  }
}

/** O servidor, ou o caminho até ele, recusou o tamanho. */
export class PhotoTooLarge extends Error {
  constructor() {
    super("A foto ficou grande demais para o envio. Escolha outra.");
    this.name = "PhotoTooLarge";
  }
}

/** Não se sabe se o envio chegou. Repetir com a mesma chave é seguro. */
export class UploadInterrupted extends Error {
  constructor() {
    super("A conexão caiu durante o envio. Sua foto continua aqui: toque em enviar de novo.");
    this.name = "UploadInterrupted";
  }
}

export type Submission = {
  /** Conta que escolheu a peça e autorizou. Nenhuma outra pode concluir o envio. */
  customerId: string;
  itemId: string;
  photo: Blob;
  /** A mesma em todas as tentativas de uma foto: a API reconhece a repetição. */
  key: string;
  showName: boolean;
  consentVersion: string;
};

const UPLOAD_TIMEOUT_MS = 120_000;

const messageOf = (body: string) => {
  try {
    const data: unknown = JSON.parse(body);
    if (!isRecord(data)) return null;
    const { message } = data;
    if (Array.isArray(message)) return message.map(String).join(" ");
    return typeof message === "string" ? message : null;
  } catch {
    return null;
  }
};

/** XMLHttpRequest porque o fetch não informa quanto do arquivo já subiu. */
export function submitPhoto(
  submission: Submission,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<MyPhoto> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) throw new AccountChanged();
    const { customerId } = submission;
    const token = accountToken(customerId);
    const form = new FormData();
    form.append("submissionKey", submission.key);
    form.append("consent", "true");
    form.append("consentVersion", submission.consentVersion);
    form.append("showName", String(submission.showName));
    form.append("file", submission.photo, "look.jpg");

    const request = new XMLHttpRequest();
    request.open("POST", `${API_URL}/community/items/${submission.itemId}/photo`);
    request.setRequestHeader("Authorization", `Bearer ${token}`);
    request.timeout = UPLOAD_TIMEOUT_MS;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    const interrupted = () => reject(new UploadInterrupted());
    request.onerror = interrupted;
    request.ontimeout = interrupted;
    // A cliente saiu da tela ou da conta.
    const cancel = () => request.abort();
    signal.addEventListener("abort", cancel, { once: true });
    request.onabort = () => reject(new AccountChanged());
    request.onloadend = () => signal.removeEventListener("abort", cancel);
    request.onload = () => {
      try {
        accountToken(customerId);
      } catch (changed) {
        reject(changed);
        return;
      }
      if (request.status >= 200 && request.status < 300) {
        try {
          resolve(JSON.parse(request.responseText) as MyPhoto);
        } catch {
          interrupted();
        }
        return;
      }
      if (request.status === 401) {
        expireSession();
        reject(new Error("Sua sessão expirou. Entre novamente."));
        return;
      }
      reject(
        request.status === 413
          ? new PhotoTooLarge()
          : new Error(
              messageOf(request.responseText) ?? "Não foi possível enviar a foto. Tente de novo.",
            ),
      );
    };
    request.send(form);
  });
}

/** Foto da própria cliente, pendente ou não. Só responde com a sessão dela. */
export async function fetchMyPhoto(
  customerId: string,
  id: string,
  signal: AbortSignal,
): Promise<Blob> {
  const response = await fetch(`${API_URL}/community/mine/${id}/small`, {
    headers: { Authorization: `Bearer ${accountToken(customerId)}` },
    cache: "no-store",
    signal,
  });
  if (!response.ok) throw new Error("Foto indisponível");
  const photo = await response.blob();
  accountToken(customerId);
  return photo;
}
