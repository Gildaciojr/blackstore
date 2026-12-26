/** Endereço de uma foto do catálogo. */
export function resolveImage(url: string): string {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  if (url.startsWith("/uploads")) return `${process.env.NEXT_PUBLIC_API_URL}${url}`;
  if (url.startsWith("/images")) return url;
  return `${process.env.NEXT_PUBLIC_API_URL}/${url}`;
}

/** Fotos da API passam pelo redimensionador; as demais são usadas como estão. */
export const canOptimize = (url: string) =>
  resolveImage(url).startsWith(`${process.env.NEXT_PUBLIC_API_URL}/uploads/`);
