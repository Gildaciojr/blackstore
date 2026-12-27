/** Leitura do catálogo no servidor, só para metadados e mapa do site. */
// O mesmo leitor que protege a página de produto no navegador.
import { cache } from "react";
import { parseProduct, type Product } from "@/lib/parseProduct";
import { parseCategories, parseHome, type HomeResponse } from "@/lib/homeData";
import { pickLooks } from "@/lib/looks";
import { imageSize, readHead, uploadUrl } from "@/lib/imageSize";
import { GALLERY_PATH, parseGallery } from "@/lib/community";
import { parseCommerceRules, type CommerceRules } from "@/lib/commerce";

export type CatalogProduct = Product;

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";
/** Endereço da API visto pelo servidor da loja; por padrão, o mesmo do navegador. */
const SERVER_API_URL = process.env.API_INTERNAL_URL || API_URL;

type Lookup<T> = { status: "ok"; data: T } | { status: "missing" } | { status: "unavailable" };

/** `fresh` é para o que aparece na tela: preço e estoque não podem vir de cache. */
async function read(path: string, fresh: boolean): Promise<Lookup<unknown>> {
  try {
    const response = await fetch(`${SERVER_API_URL}${path}`, {
      ...(fresh ? { cache: "no-store" as const } : { next: { revalidate: 300 } }),
      signal: AbortSignal.timeout(4000),
    });
    if (response.status === 404) return { status: "missing" };
    if (!response.ok) return { status: "unavailable" };

    const body = await response.text();
    return body ? { status: "ok", data: JSON.parse(body) as unknown } : { status: "missing" };
  } catch {
    // A página continua funcionando sem os metadados específicos.
    return { status: "unavailable" };
  }
}

/**
 * Resposta fora do formato é tratada como indisponível, nunca usada. `cache` faz a
 * página e os metadados dividirem uma única consulta à API.
 */
export const getProduct = cache(async (slug: string): Promise<Lookup<CatalogProduct>> => {
  const result = await read(`/products/${encodeURIComponent(slug)}`, true);
  if (result.status !== "ok") return result;
  const product = parseProduct(result.data);
  return product ? { status: "ok", data: product } : { status: "unavailable" };
});

async function readProducts(fresh: boolean): Promise<Lookup<CatalogProduct[]>> {
  const result = await read("/products", fresh);
  if (result.status !== "ok") return result;
  return Array.isArray(result.data)
    ? {
        status: "ok",
        data: result.data.flatMap((item: unknown) => parseProduct(item) ?? []),
      }
    : { status: "unavailable" };
}

/** Mapa do site: um item malformado fica de fora sem derrubar os demais. */
export const getProducts = () => readProducts(false);

/** Primeira exibição do catálogo. Sem resposta, o navegador busca como antes. */
export async function getCatalog() {
  const [products, categories] = await Promise.all([
    readProducts(true),
    read("/categories", true),
  ]);
  if (products.status !== "ok" || categories.status !== "ok") return null;
  return { products: products.data, categories: parseCategories(categories.data) };
}

/** Regras do atacado já na primeira pintura. Sem resposta, o navegador busca. */
export async function getCommerceRules(): Promise<CommerceRules | null> {
  const result = await read("/commerce", true);
  return result.status === "ok" ? parseCommerceRules(result.data) : null;
}

/** Cada envio de foto gera um nome novo, então o formato lido não muda. */
const wideByPath = new Map<string, boolean>();

async function isWide(path: string): Promise<boolean | undefined> {
  // Só arquivos enviados à própria loja; nada de buscar endereços de terceiros.
  const url = uploadUrl(path, SERVER_API_URL);
  if (!url) return undefined;
  const known = wideByPath.get(path);
  if (known !== undefined) return known;
  try {
    const head = await readHead(url, 1500);
    if (!head) return undefined;
    const size = imageSize(head);
    if (!size) return undefined;
    if (wideByPath.size >= 200) wideByPath.clear();
    wideByPath.set(path, size.width > size.height);
    return size.width > size.height;
  } catch {
    // Sem a resposta, o navegador decide o formato quando a foto chega.
    return undefined;
  }
}

/** Formato de cada foto da abertura, pelo caminho cadastrado. */
async function heroShapes(home: HomeResponse | null): Promise<Record<string, boolean>> {
  const shapes: Record<string, boolean> = {};
  await Promise.all(
    (home?.hero ?? []).map(async (item) => {
      const path = item.hero.image ?? item.product.image;
      const wide = await isWide(path);
      if (wide !== undefined) shapes[path] = wide;
    }),
  );
  return shapes;
}

export async function getHomePage() {
  const [home, categories, products, community] = await Promise.all([
    read("/home", true),
    read("/categories", true),
    // Fotos das categorias e looks, estes com preço: sem cache.
    readProducts(true),
    // Sem cache: uma foto retirada não pode reaparecer.
    read(GALLERY_PATH, true),
  ]);

  // Uma foto por categoria; só o endereço da imagem vai para o navegador.
  const covers: Record<string, string> = {};
  if (products.status === "ok") {
    for (const product of products.data) {
      if (product.categoryId && product.image) covers[product.categoryId] ??= product.image;
    }
  }

  const parsedHome = home.status === "ok" ? parseHome(home.data) : null;

  return {
    looks: pickLooks(parsedHome, products.status === "ok" ? products.data : []),
    covers,
    heroShapes: await heroShapes(parsedHome),
    home: parsedHome,
    gallery: community.status === "ok" ? parseGallery(community.data) : null,
    categories: categories.status === "ok" ? parseCategories(categories.data) : [],
  };
}

export function absoluteImage(path: string, siteUrl: string): string {
  if (/^https?:\/\//.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${normalized.startsWith("/images") ? siteUrl : API_URL}${normalized}`;
}

/** Identifica esta montagem da página, para reconhecer quando ela vem do cache. */
export const renderStamp = () => Date.now();
