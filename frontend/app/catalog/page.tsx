import CatalogView from "@/components/catalog/CatalogView";
import { getCatalog, renderStamp } from "@/lib/serverCatalog";

export const dynamic = "force-dynamic";

export default async function CatalogPage() {
  const initial = await getCatalog();

  return <CatalogView initial={initial} renderedAt={renderStamp()} />;
}
