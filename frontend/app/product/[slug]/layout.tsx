import type { Metadata } from "next";
import { pageMetadata, SITE_NAME, SITE_URL } from "@/lib/seo";
import { absoluteImage, getProduct, type CatalogProduct } from "@/lib/serverCatalog";
import { priceRange } from "@/lib/commerce";

type Props = { params: Promise<{ slug: string }>; children: React.ReactNode };

function summary(product: CatalogProduct): string {
  const text = (product.description ?? "").replace(/\s+/g, " ").trim();
  if (!text) return `${product.name} na ${SITE_NAME}.`;
  return text.length > 155 ? `${text.slice(0, 152).trimEnd()}...` : text;
}

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { slug } = await params;
  const result = await getProduct(slug);

  if (result.status === "missing") {
    return { title: "Produto não encontrado", robots: { index: false } };
  }
  if (result.status === "unavailable") return pageMetadata("Produto");

  const product = result.data;
  const base = pageMetadata(product.name, summary(product));
  const images = [absoluteImage(product.image, SITE_URL)];

  return {
    ...base,
    openGraph: { ...base.openGraph, images },
    twitter: { card: "summary_large_image", images },
  };
}

export default async function ProductLayout({ params, children }: Props) {
  const { slug } = await params;
  const result = await getProduct(slug);
  if (result.status !== "ok") return children;

  const product = result.data;
  const units = product.variants?.length
    ? product.variants.reduce((total, variant) => total + variant.stock, 0)
    : product.stock;
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: summary(product),
    image: absoluteImage(product.image, SITE_URL),
    offers: {
      "@type": "Offer",
      url: `${SITE_URL}/product/${product.slug}`,
      price: priceRange(product).min.toFixed(2),
      priceCurrency: "BRL",
      availability: `https://schema.org/${
        units <= 0 ? "OutOfStock" : product.madeToOrder ? "MadeToOrder" : "InStock"
      }`,
    },
  };

  return (
    <>
      <script
        type="application/ld+json"
        // "<" é escapado para o texto do produto não encerrar a marcação.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }}
      />
      {children}
    </>
  );
}
