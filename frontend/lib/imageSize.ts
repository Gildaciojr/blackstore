/**
 * Largura e altura de uma imagem a partir dos primeiros bytes do arquivo. Serve
 * para o servidor montar a abertura já no formato certo, sem esperar a foto.
 */
export type Size = { width: number; height: number };

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));

/** Orientação gravada pela câmera: de 5 a 8 a foto é exibida girada em 90 graus. */
function exifRotates(view: DataView, start: number, end: number): boolean {
  // "Exif\0\0" seguido do cabeçalho TIFF.
  const tiff = start + 6;
  if (tiff + 8 > end) return false;
  const little = view.getUint16(tiff) === 0x4949;
  const directory = tiff + view.getUint32(tiff + 4, little);
  if (directory + 2 > end) return false;
  const entries = view.getUint16(directory, little);
  for (let i = 0; i < entries; i++) {
    const entry = directory + 2 + i * 12;
    if (entry + 12 > end) return false;
    if (view.getUint16(entry, little) === 0x0112) {
      return view.getUint16(entry + 8, little) >= 5;
    }
  }
  return false;
}

function jpegSize(bytes: Uint8Array, view: DataView): Size | null {
  let offset = 2;
  let rotated = false;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    const length = view.getUint16(offset + 2);
    if (marker === 0xe1 && ascii(bytes, offset + 4, 4) === "Exif") {
      rotated = exifRotates(view, offset + 4, Math.min(bytes.length, offset + 2 + length));
    }
    // Quadros (SOF); C4, C8 e CC são tabelas, não quadros.
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (offset + 9 > bytes.length) return null;
      const height = view.getUint16(offset + 5);
      const width = view.getUint16(offset + 7);
      return rotated ? { width: height, height: width } : { width, height };
    }
    offset += 2 + length;
  }
  return null;
}

export function imageSize(bytes: Uint8Array): Size | null {
  if (bytes.length < 30) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (bytes[0] === 0xff && bytes[1] === 0xd8) return jpegSize(bytes, view);
  if (bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG") {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    const kind = ascii(bytes, 12, 4);
    const u24 = (at: number) => bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16);
    if (kind === "VP8X") return { width: u24(24) + 1, height: u24(27) + 1 };
    if (kind === "VP8 ") {
      return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
    }
    if (kind === "VP8L") {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

/** Máximo lido de cada foto para descobrir o formato. */
export const HEAD_LIMIT = 262144;

/**
 * Endereço de um arquivo enviado à própria API, ou null. Só caminhos simples dentro
 * de /uploads/: nada de outro servidor, de subir pastas ou de parâmetros.
 */
export function uploadUrl(path: string, apiUrl: string): string | null {
  if (!/^\/uploads\/[^\\?#%]+$/.test(path)) return null;
  if (path.split("/").slice(1).some((part) => part === "" || part === "." || part === "..")) {
    return null;
  }
  try {
    const base = new URL(apiUrl);
    const url = new URL(path, base);
    return url.origin === base.origin && url.pathname.startsWith("/uploads/") ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Começo do arquivo, com no máximo HEAD_LIMIT bytes mesmo que o servidor ignore o
 * Range e mande tudo. Redirecionamento é recusado; o prazo vale também para o corpo.
 */
export async function readHead(url: string, timeoutMs: number): Promise<Uint8Array | null> {
  const response = await fetch(url, {
    headers: { Range: `bytes=0-${HEAD_LIMIT - 1}` },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    return null;
  }

  const reader = response.body.getReader();
  const head = new Uint8Array(HEAD_LIMIT);
  let length = 0;
  try {
    while (length < HEAD_LIMIT) {
      const { done, value } = await reader.read();
      if (done) break;
      const part = value.subarray(0, HEAD_LIMIT - length);
      head.set(part, length);
      length += part.length;
    }
  } finally {
    // Encerra o restante do envio sem lê-lo.
    await reader.cancel().catch(() => undefined);
  }
  return head.subarray(0, length);
}
