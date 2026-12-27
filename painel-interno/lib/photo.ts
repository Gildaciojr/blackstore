/** Preparo e envio das fotos da Comunidade. Mesmas regras do envio feito pela cliente na loja. */
import { ApiError, uploadForm } from "@/lib/api";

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

/**
 * Envia o formulário com a foto. Se o servidor, ou o caminho até ele, recusar o tamanho, uma
 * versão mais leve segue sozinha, com a mesma chave: nunca viram duas fotos.
 */
export async function sendPhoto<T>(
  path: string,
  photo: Blob,
  fields: Record<string, string>,
  onProgress: (fraction: number) => void,
): Promise<T> {
  const send = (file: Blob) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.append(name, value);
    form.append("file", file, "look.jpg");
    return uploadForm<T>(path, form, onProgress);
  };
  try {
    return await send(photo);
  } catch (failure) {
    if (!(failure instanceof ApiError) || failure.status !== 413) throw failure;
    if (photo.size <= LIGHT_UPLOAD_BYTES) throw failure;
    return send(await preparePhoto(photo, LIGHT_UPLOAD_BYTES));
  }
}
