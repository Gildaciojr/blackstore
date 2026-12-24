import CatalogView from "@/components/catalog/CatalogView";
import { getCatalog, getCommerceRules, renderStamp } from "@/lib/serverCatalog";

export const dynamic = "force-dynamic";

export default async function WholesalePage() {
  const [initial, rules] = await Promise.all([getCatalog(), getCommerceRules()]);

  return (
    <CatalogView
      initial={initial}
      initialRules={rules}
      renderedAt={renderStamp()}
      mode="wholesale"
    />
  );
}
