import type { Metadata } from "next";
import CatalogView from "@/components/catalog/CatalogView";
import { getCatalog, renderStamp } from "@/lib/serverCatalog";
import { collectionHref, findCollection } from "@/lib/collections";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

/** O link de uma coleção é compartilhado com o nome dela; os demais seguem o do catálogo. */
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}): Promise<Metadata> {
  const { colecao } = await searchParams;
  const collection = typeof colecao === "string" ? findCollection(colecao) : undefined;
  if (!collection) return {};
  const metadata = pageMetadata(
    collection.name,
    `${collection.name} na Blackstore: veja os modelos, tamanhos e preços.`,
  );
  const url = collectionHref(collection.slug);
  return { ...metadata, alternates: { canonical: url }, openGraph: { ...metadata.openGraph, url } };
}

export default async function CatalogPage() {
  const initial = await getCatalog();

  return <CatalogView initial={initial} renderedAt={renderStamp()} />;
}
