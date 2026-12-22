import ProductView from "@/components/product/ProductView";
import { getProduct, renderStamp } from "@/lib/serverCatalog";

export const dynamic = "force-dynamic";

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const result = await getProduct(slug);

  return (
    <ProductView
      key={slug}
      slug={slug}
      initialProduct={result.status === "ok" ? result.data : null}
      renderedAt={renderStamp()}
    />
  );
}
