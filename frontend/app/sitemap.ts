import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";
import { getProducts } from "@/lib/serverCatalog";

// Lido da API a cada visita (com cache de 5 minutos), nunca congelado no build.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const result = await getProducts();
  const products = result.status === "ok" ? result.data : [];

  return [
    { url: `${SITE_URL}/` },
    { url: `${SITE_URL}/catalog` },
    ...["/sobre", "/trocas", "/privacidade", "/termos"].map((path) => ({ url: `${SITE_URL}${path}` })),
    ...products.map((product) => ({
      url: `${SITE_URL}/product/${encodeURIComponent(product.slug)}`,
    })),
  ];
}
