"use client";

import Link from "next/link";
import { ExternalLink, Layers } from "lucide-react";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import Thumb from "@/components/ui/Thumb";
import { useResource } from "@/lib/resource";
import { type Collection, COLLECTIONS, COLLECTIONS_PATH, productsOf } from "../collections";
import type { Product } from "../types/types";
import { PRODUCTS } from "./useProductSave";

const STORE_URL = process.env.NEXT_PUBLIC_STORE_URL || "https://blackstore.cloud";
const PHOTOS = 5;
const NAMES = 3;

export default function CollectionList() {
  const collections = useResource<Collection[]>(COLLECTIONS);
  const products = useResource<Product[]>(PRODUCTS);
  const ready = collections.data !== undefined && products.data !== undefined;
  const failed = [collections, products].find((item) => item.error);

  return (
    <section className="space-y-5">
      <PageHeader
        title="Coleções"
        description="Escolha os produtos que aparecem em cada filtro da loja. Nada muda no cadastro, no preço ou no estoque deles."
      />
      {failed?.error && (
        <LoadError
          message={failed.error}
          stale={ready}
          onRetry={() => void Promise.all([collections.refresh(), products.refresh()])}
        />
      )}
      {!ready && !failed && <RowsSkeleton rows={3} height={196} />}
      {ready && collections.data?.length === 0 && (
        <EmptyState icon={Layers} title="Nenhuma coleção disponível" />
      )}
      {ready && (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {collections.data?.map((collection) => (
            <CollectionCard
              key={collection.id}
              collection={collection}
              products={productsOf(collection, products.data ?? [])}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function CollectionCard({ collection, products }: { collection: Collection; products: Product[] }) {
  const count = products.length;
  const hidden = products.filter((product) => product.active === false).length;
  const names = products.slice(0, NAMES).map((product) => product.name);
  const rest = count - names.length;

  return (
    <li className="card flex flex-col gap-4 p-4 sm:p-5">
      <div>
        <h2 className="text-lg font-semibold leading-snug">{collection.name}</h2>
        <p className="mt-0.5 text-sm tabular-nums text-[var(--muted2)]">
          {count === 0 ? "Nenhum produto" : count === 1 ? "1 produto" : `${count} produtos`}
          {hidden > 0 && ` · ${hidden} fora da loja`}
        </p>
      </div>
      {count === 0 ? (
        <p className="flex min-h-20 flex-1 items-center rounded-lg border border-dashed border-[var(--line-2)] px-4 text-sm text-[var(--muted2)]">
          Na loja, este filtro aparece vazio até você escolher os produtos.
        </p>
      ) : (
        <div className="flex-1">
          <div className="grid grid-cols-5 gap-1.5">
            {products.slice(0, PHOTOS).map((product, index) => (
              <span key={product.id} className="relative block">
                <Thumb src={product.image} size={128} className="aspect-[4/5] w-full" />
                {index === PHOTOS - 1 && count > PHOTOS && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-lg bg-black/70 text-sm font-semibold tabular-nums">
                    +{count - PHOTOS + 1}
                  </span>
                )}
              </span>
            ))}
          </div>
          <p className="mt-3 break-words text-sm leading-relaxed text-[var(--muted)]">
            {names.join(", ")}
            {rest > 0 && ` e mais ${rest}`}
          </p>
        </div>
      )}
      <div className="flex gap-2">
        <Link
          href={`${COLLECTIONS_PATH}/${collection.id}`}
          aria-label={`Gerenciar ${collection.name}`}
          className="btn btn-primary flex-1"
        >
          Gerenciar
        </Link>
        <a
          href={`${STORE_URL}/catalog?colecao=${collection.slug}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Ver ${collection.name} na loja`}
          title="Ver na loja"
          className="icon-btn border border-[var(--line-2)]"
        >
          <ExternalLink size={17} aria-hidden />
        </a>
      </div>
    </li>
  );
}
