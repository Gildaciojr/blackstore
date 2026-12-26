"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Shirt } from "lucide-react";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import { useResource } from "@/lib/resource";
import ProductForm from "../components/ProductForm";
import { PRODUCTS } from "../components/useProductSave";
import { LIST_PATH } from "../session";
import type { Product } from "../types/types";

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const products = useResource<Product[]>(PRODUCTS);
  const product = products.data?.find((item) => item.id === id);

  // O formulário guarda a leitura com que abriu; novas leituras não apagam o que foi digitado.
  if (product) return <ProductForm key={product.id} product={product} />;
  if (products.error) {
    return <LoadError message={products.error} onRetry={() => void products.refresh()} />;
  }
  if (!products.data || products.loading) return <RowsSkeleton rows={4} height={180} />;
  return (
    <EmptyState icon={Shirt} title="Produto não encontrado">
      <Link href={LIST_PATH} className="btn mt-2">
        Voltar para produtos
      </Link>
    </EmptyState>
  );
}
