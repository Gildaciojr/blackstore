"use client";

import { Suspense, useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import ProductCard from "@/components/ui/ProductCard";
import Reveal from "@/components/ui/Reveal";
import ProductQuickView, {
  Product as QuickProduct,
} from "@/components/ui/ProductQuickView";
import { Search, SlidersHorizontal } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFreshOnReuse } from "@/hooks/useFreshOnReuse";
import { parseProduct } from "@/lib/parseProduct";
import { parseBestSellerIds, parseCategories } from "@/lib/homeData";
import {
  applyFilters,
  availableUnits,
  parseFilters,
  PRICE_RANGES,
  SIZES,
  SORTS,
  toSearch,
  type CatalogFilters,
} from "@/lib/catalog";

type Media = {
  id: string;
  type?: string;
  title?: string | null;
  url: string;
  productId?: string | null;
  createdAt?: string;
};

type Variant = {
  id: string;
  size: string;
  stock: number;
};

type Product = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  price: number;
  oldPrice?: number | null;
  image: string;
  medias?: Media[]; // 🔥 CORREÇÃO: Alinhado com a resposta real da API NestJS
  categoryId: string;
  stock: number;
  variants?: Variant[];
  createdAt?: string;
};

type Category = {
  id: string;
  name: string;
  slug: string;
};

type InitialCatalog = { products: Product[]; categories: Category[] } | null;

export default function CatalogView({
  initial,
  renderedAt,
}: {
  initial: InitialCatalog;
  renderedAt: number;
}) {
  return (
    <Suspense>
      <CatalogPage initial={initial} renderedAt={renderedAt} />
    </Suspense>
  );
}

function CatalogPage({ initial, renderedAt }: { initial: InitialCatalog; renderedAt: number }) {
  const [products, setProducts] = useState<Product[]>(initial?.products ?? []);
  const [categories, setCategories] = useState<Category[]>(initial?.categories ?? []);
  const reused = useFreshOnReuse(renderedAt);

  const [bestSellerIds, setBestSellerIds] = useState<string[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    initial ? "ready" : "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const [showFilters, setShowFilters] = useState(false);

  const searchParams = useSearchParams();
  const filters = parseFilters(new URLSearchParams(searchParams.toString()), categories);

  // Os filtros vivem no endereço: voltar do produto mantém a busca.
  function update(changes: Partial<CatalogFilters>) {
    window.history.replaceState(null, "", `/catalog${toSearch({ ...filters, ...changes })}`);
  }

  function clearFilters() {
    window.history.replaceState(null, "", "/catalog");
  }

  const [selectedProduct, setSelectedProduct] = useState<QuickProduct | null>(
    null,
  );

  useEffect(() => {
    // O servidor já entregou o catálogo: não repete a consulta.
    if (initial && !reused && attempt === 0) return;

    async function loadData() {
      try {
        const [productsData, categoriesData] = await Promise.all([
          apiFetch<unknown>("/products"),
          apiFetch<unknown>("/categories"),
        ]);
        // Mesmas regras da leitura no servidor: item malformado fica de fora.
        if (!Array.isArray(productsData) || !Array.isArray(categoriesData)) {
          throw new Error("Resposta inválida do catálogo");
        }

        setProducts(productsData.flatMap((item: unknown) => parseProduct(item) ?? []));
        setCategories(parseCategories(categoriesData));
        setStatus("ready");
      } catch (err) {
        console.error("Erro ao carregar dados do catálogo:", err);
        setStatus("error");
      }
    }

    loadData();
  }, [attempt, initial, reused]);

  useEffect(() => {
    if (!filters.bestSellers) return;
    apiFetch<unknown>("/home")
      .then((home) => setBestSellerIds(parseBestSellerIds(home)))
      .catch(() => setBestSellerIds([]));
  }, [filters.bestSellers]);

  function resolveImage(url: string) {
    if (!url) return "";
    if (url.startsWith("/images")) return url;
    if (url.startsWith("http")) return url;
    return `${process.env.NEXT_PUBLIC_API_URL}${url}`;
  }

  // 🔥 Mapeia as mídias vindas do backend NestJS (product.medias) para URLs absolutas de imagem
  const getImages = useCallback((product: Product): string[] => {
    const gallery = product.medias?.map((m) => resolveImage(m.url)) ?? [];
    const cover = resolveImage(product.image);

    if (!gallery.length) return [cover];
    if (!gallery.includes(cover)) return [cover, ...gallery];
    return gallery;
  }, []);

  const filtered = applyFilters(products, filters, categories, bestSellerIds);
  const hasFilters = toSearch(filters) !== "";

  return (
    <div className="pt-4 md:pt-8 pb-24 bg-[#0b0b0d] min-h-screen">
      <div className="max-w-[1500px] mx-auto px-4 md:px-8">
        {/* HEADER */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6 mb-6 md:mb-10">
          <div>
            <p className="uppercase text-[11px] md:text-xs tracking-[0.35em] text-white/60">
              coleção
            </p>

            <h1 className="mt-2 text-3xl md:text-4xl font-light">
              <span className="text-white">Catálogo </span>
              <span className="bs-title">Blackstore</span>
            </h1>

            <p className="mt-3 text-white/60 max-w-xl text-xs md:text-sm">
              Moda fitness e vestidos premium pensados para mulheres que
              valorizam presença, design e autenticidade.
            </p>
          </div>

          {/* SEARCH OTIMIZADA (Filtragem local instantânea sem requisições excessivas) */}
          <div className="relative w-full lg:w-[320px]">
            <Search
              size={16}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-white/60"
            />

            <input
              type="text"
              placeholder="Buscar produto..."
              value={filters.query}
              aria-label="Buscar produto"
              onChange={(e) => update({ query: e.target.value })}
              className="
                w-full
                pl-10 pr-4 py-3 md:py-4
                rounded-full
                bg-black
                border border-white/10
                text-sm
                text-white/80
                placeholder:text-white/45
                focus:outline-none
                focus:border-[var(--gold)]
                transition-colors
              "
            />
          </div>
        </div>

        {/* TOOLBAR */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8 md:mb-12 overflow-hidden">
          <div className="text-[11px] md:text-xs tracking-[0.35em] uppercase text-white/60 whitespace-nowrap shrink-0">
            {status === "ready"
              ? `${filtered.length} ${filtered.length === 1 ? "produto" : "produtos"}`
              : "\u00a0"}
          </div>

          {/* CATEGORIAS COM SCROLL HORIZONTAL NATIVO */}
          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide snap-x w-full md:w-auto">
            <button
              onClick={() => update({ category: "all", bestSellers: false })}
              className={`min-h-11 px-5 rounded-full border whitespace-nowrap snap-start transition text-xs md:text-sm ${
                filters.category === "all" && !filters.bestSellers
                  ? "bg-[var(--gold)] border-[var(--gold)] text-black font-semibold"
                  : "bg-white/5 border-white/10 text-white/70 hover:bg-white/10"
              }`}
            >
              Todos
            </button>

            {categories.map((cat) => (
              <button
                key={cat.id}
                onClick={() => update({ category: cat.slug, bestSellers: false })}
                className={`min-h-11 px-5 rounded-full border whitespace-nowrap snap-start transition text-xs md:text-sm ${
                  filters.category === cat.slug
                    ? "bg-[var(--gold)] border-[var(--gold)] text-black font-semibold"
                    : "bg-white/5 border-white/10 text-white/70 hover:bg-white/10"
                }`}
              >
                {cat.name}
              </button>
            ))}
          </div>
        </div>

        {/* FILTROS E ORDENAÇÃO */}
        <button
          type="button"
          aria-expanded={showFilters}
          aria-controls="catalog-filters"
          onClick={() => setShowFilters((value) => !value)}
          className="bs-btn bs-btn-secondary -mt-6 mb-4 w-full md:hidden"
        >
          <SlidersHorizontal size={16} />
          Filtrar e ordenar
        </button>
        <div
          id="catalog-filters"
          className={`${showFilters ? "grid" : "hidden"} mb-8 grid-cols-1 min-[360px]:grid-cols-2 gap-3 md:-mt-6 md:mb-10 md:flex md:flex-wrap md:items-center`}
        >
          {filters.bestSellers && (
            <p className="min-[360px]:col-span-2 text-sm text-[var(--gold)]">Mostrando os mais vendidos</p>
          )}
          <select
            aria-label="Ordenar por"
            value={filters.sort}
            onChange={(e) => update({ sort: e.target.value as CatalogFilters["sort"] })}
            className="min-h-11 min-w-0 rounded-full border border-white/15 bg-black px-4 text-sm"
          >
            {SORTS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Tamanho"
            value={filters.size}
            onChange={(e) => update({ size: e.target.value })}
            className="min-h-11 min-w-0 rounded-full border border-white/15 bg-black px-4 text-sm"
          >
            <option value="">Todos os tamanhos</option>
            {SIZES.map((size) => (
              <option key={size} value={size}>
                Tamanho {size}
              </option>
            ))}
          </select>
          <select
            aria-label="Faixa de preço"
            value={filters.price}
            onChange={(e) => update({ price: e.target.value })}
            className="min-h-11 min-w-0 rounded-full border border-white/15 bg-black px-4 text-sm"
          >
            <option value="">Qualquer preço</option>
            {PRICE_RANGES.map((range) => (
              <option key={range.value} value={range.value}>
                {range.label}
              </option>
            ))}
          </select>
          <label className="flex min-h-11 items-center gap-2 px-1 text-sm text-white/80">
            <input
              type="checkbox"
              checked={filters.onlyAvailable}
              onChange={(e) => update({ onlyAvailable: e.target.checked })}
              className="h-4 w-4 accent-[var(--gold)]"
            />
            Só disponíveis
          </label>
          {hasFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="min-[360px]:col-span-2 min-h-11 text-sm text-white/70 underline underline-offset-4 hover:text-[var(--gold)]"
            >
              Limpar filtros
            </button>
          )}
        </div>

        {status === "loading" && (
          <p role="status" className="py-20 text-center text-sm text-white/60">
            Carregando produtos...
          </p>
        )}

        {status === "error" && (
          <div role="alert" className="flex flex-col items-center py-20 text-center">
            <p className="text-sm text-white/70">
              Não foi possível carregar o catálogo. Verifique sua conexão.
            </p>
            <button
              type="button"
              onClick={() => {
                setStatus("loading");
                setAttempt((value) => value + 1);
              }}
              className="mt-5 min-h-11 rounded-full bg-[var(--gold)] px-8 text-xs font-semibold uppercase tracking-widest text-black"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {/* EMPTY STATE */}
        {status === "ready" && filtered.length === 0 && (
          <div className="flex flex-col items-center justify-center py-20 text-center">
            <Search size={48} className="text-white/20 mb-4" />
            <p className="text-white/65 text-sm md:text-base">
              Nenhum produto encontrado para esta busca ou categoria.
            </p>
            <button
              onClick={clearFilters}
              className="mt-6 px-6 py-2 text-xs tracking-widest uppercase border border-white/20 rounded-full hover:bg-white/5 transition"
            >
              Limpar Filtros
            </button>
          </div>
        )}

        {/* GRID */}
        <h2 className="sr-only">Produtos</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-3 md:gap-x-8 gap-y-8 md:gap-y-14">
          {filtered.map((product, index) => {
            const imageUrl = resolveImage(product.image);
            const productGallery = getImages(product);

            const totalStock = availableUnits(product);

            return (
              <Reveal key={product.id} delay={Math.min(index, 8) * 0.03}>
                <ProductCard
                  // As primeiras imagens são o maior conteúdo da primeira tela.
                  priority={index < 2}
                  id={product.id}
                  slug={product.slug}
                  image={imageUrl}
                  images={productGallery} // 🔥 Repassando as mídias para as setas internas do Card funcionarem no Catálogo
                  name={product.name}
                  price={product.price}
                  oldPrice={product.oldPrice ?? undefined}
                  stock={totalStock}
                  variants={product.variants}
                  onQuickView={() =>
                    setSelectedProduct({
                      id: product.id,
                      name: product.name,
                      price: product.price,
                      image: imageUrl,
                      images: productGallery, // 🔥 Repassando a array completa de fotos resolvidas para o QuickView
                      oldPrice: product.oldPrice ?? undefined,
                      variants: product.variants,
                      stock: totalStock,
                      description: product.description ?? undefined,
                    })
                  }
                />
              </Reveal>
            );
          })}
        </div>
      </div>

      {selectedProduct && (
        <ProductQuickView
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  );
}