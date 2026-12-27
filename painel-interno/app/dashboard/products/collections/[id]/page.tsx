"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Layers } from "lucide-react";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import { useResource } from "@/lib/resource";
import { type Collection, COLLECTIONS, COLLECTIONS_PATH } from "../../collections";
import CollectionEditor from "../../components/CollectionEditor";
import { PRODUCTS } from "../../components/useProductSave";
import type { Product } from "../../types/types";

export default function CollectionPage() {
  const { id } = useParams<{ id: string }>();
  const collections = useResource<Collection[]>(COLLECTIONS);
  const products = useResource<Product[]>(PRODUCTS);
  const collection = collections.data?.find((item) => item.id === id);

  if (collection && products.data) {
    return <CollectionEditor key={collection.id} collection={collection} products={products.data} />;
  }
  const failed = [collections, products].find((item) => item.error && !item.data);
  if (failed?.error) {
    return <LoadError message={failed.error} onRetry={() => void failed.refresh()} />;
  }
  if (!collections.data || !products.data || collections.loading) {
    return <RowsSkeleton rows={8} height={76} />;
  }
  return (
    <EmptyState icon={Layers} title="Coleção não encontrada">
      <Link href={COLLECTIONS_PATH} className="btn mt-2">
        Voltar para coleções
      </Link>
    </EmptyState>
  );
}
