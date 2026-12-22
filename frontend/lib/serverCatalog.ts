/** Leitura do catálogo no servidor, só para metadados e mapa do site. */
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

export type CatalogProduct = {
  slug: string;
  name: string;
  description?: string | null;
  price: number;
  image: string;
  stock: number;
  variants?: { stock: number }[];
  createdAt?: string;
};

type Lookup<T> = { status: "ok"; data: T } | { status: "missing" } | { status: "unavailable" };

async function read<T>(path: string): Promise<Lookup<T>> {
  try {
    const response = await fetch(`${API_URL}${path}`, {
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(4000),
    });
    if (response.status === 404) return { status: "missing" };
    if (!response.ok) return { status: "unavailable" };

    const body = await response.text();
    return body ? { status: "ok", data: JSON.parse(body) as T } : { status: "missing" };
  } catch {
    // A página continua funcionando sem os metadados específicos.
    return { status: "unavailable" };
  }
}

export const getProduct = (slug: string) =>
  read<CatalogProduct>(`/products/${encodeURIComponent(slug)}`);

export const getProducts = () => read<CatalogProduct[]>("/products");

export function absoluteImage(path: string, siteUrl: string): string {
  if (/^https?:\/\//.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${normalized.startsWith("/images") ? siteUrl : API_URL}${normalized}`;
}
