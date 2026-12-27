"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import ProductCard from "@/components/ui/ProductCard";
import Reveal from "@/components/ui/Reveal";
import ProductQuickView, {
  Product as QuickProduct,
} from "@/components/ui/ProductQuickView";
import { Search, SlidersHorizontal, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFreshOnReuse } from "@/hooks/useFreshOnReuse";
import { useCommerce } from "@/store/commerce";
import type { CommerceRules } from "@/lib/commerce";
import WholesaleCard from "@/components/commerce/WholesaleCard";
import WholesaleStatus from "@/components/commerce/WholesaleStatus";
import PreparationNotice from "@/components/commerce/PreparationNotice";
import MiniBag from "@/components/commerce/MiniBag";
import Link from "next/link";
import { parseProduct } from "@/lib/parseProduct";
import { COLLECTIONS, findCollection } from "@/lib/collections";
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
  price?: number;
  wholesalePrice?: number | null;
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
  maxQuantity?: number | null;
  variants?: Variant[];
  createdAt?: string;
  wholesalePrice?: number | null;
  madeToOrder?: boolean;
  collections?: string[];
};

type Category = {
  id: string;
  name: string;
  slug: string;
};

type InitialCatalog = { products: Product[]; categories: Category[] } | null;

/** O atacado usa o mesmo catálogo, busca e filtros, com a grade de tamanhos. */
type Mode = "catalog" | "wholesale";

const soldWholesale = (product: Product) =>
  product.variants && product.variants.length > 0
    ? product.variants.some((variant) => typeof variant.wholesalePrice === "number")
    : typeof product.wholesalePrice === "number";

export default function CatalogView({
  initial,
  renderedAt,
  mode = "catalog",
  initialRules = null,
}: {
  initialRules?: CommerceRules | null;
  initial: InitialCatalog;
  renderedAt: number;
  mode?: Mode;
}) {
  // Sem <Suspense>: as duas páginas são montadas a cada visita, então a lista vai inteira
  // no HTML. Dentro dele, o React a enviava oculta e só a revelava 300 ms depois.
  return (
    <CatalogPage
      initial={initial}
      initialRules={initialRules}
      renderedAt={renderedAt}
      mode={mode}
    />
  );
}

function CatalogPage({
  initial,
  renderedAt,
  mode,
  initialRules,
}: {
  initialRules: CommerceRules | null;
  initial: InitialCatalog;
  renderedAt: number;
  mode: Mode;
}) {
  const wholesale = mode === "wholesale";
  const basePath = wholesale ? "/atacado" : "/catalog";
  const rules = useCommerce((state) => state.rules) ?? initialRules;
  const [products, setProducts] = useState<Product[]>(initial?.products ?? []);
  const [categories, setCategories] = useState<Category[]>(initial?.categories ?? []);
  const reused = useFreshOnReuse(renderedAt);
  // Sob encomenda não há o que filtrar por disponibilidade.
  const madeToOrder = useCommerce((state) => state.rules?.enabled ?? false);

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
    window.history.replaceState(null, "", `${basePath}${toSearch({ ...filters, ...changes })}`);
  }

  // Trocar de coleção é navegar: o botão voltar desfaz a escolha.
  function navigate(changes: Partial<CatalogFilters>) {
    window.history.pushState(null, "", `${basePath}${toSearch({ ...filters, ...changes })}`);
  }

  function clearFilters() {
    if (filters.collection) window.history.pushState(null, "", basePath);
    else window.history.replaceState(null, "", basePath);
  }

  const collection = findCollection(filters.collection);
  const collectionStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // No celular, a coleção ativa pode estar fora da parte visível da faixa.
    const strip = collectionStrip.current;
    const active = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !active) return;
    const start = active.offsetLeft - strip.offsetLeft;
    strip.scrollTo({ left: start - (strip.clientWidth - active.offsetWidth) / 2 });
  }, [filters.collection]);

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

  const offered = wholesale ? products.filter(soldWholesale) : products;
  const filtered = applyFilters(offered, filters, categories, bestSellerIds);
  const hasFilters = toSearch(filters) !== "";
  const onlyCollection = hasFilters && toSearch({ ...filters, collection: "" }) === "";
  // No celular estes controles ficam recolhidos; o botão avisa que há algum em uso.
  const hiddenFilters =
    filters.size !== "" ||
    filters.price !== "" ||
    filters.sort !== "relevancia" ||
    filters.onlyAvailable;

  return (
    <div className="pt-4 md:pt-8 pb-24 bg-[#0b0b0d] min-h-screen">
      <div className="max-w-[1500px] mx-auto px-4 md:px-8">
        {/* HEADER */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 mb-4 md:mb-8">
          <div>
            <h1 className="bs-heading">
              {wholesale ? "Atacado" : "Catálogo"}{" "}
              <span className="text-[var(--gold)]">Blackstore</span>
            </h1>

            {wholesale ? (
              <p className="mt-1 text-sm text-white/70 max-w-xl">
                {rules?.enabled
                  ? `A partir de ${rules.wholesaleMinPieces} peças, misturando modelos e tamanhos, cada peça sai com desconto.`
                  : "\u00a0"}
              </p>
            ) : (
              <p className="mt-1 hidden text-sm text-white/60 max-w-xl md:block">
                Moda fitness e vestidos premium pensados para mulheres que
                valorizam presença, design e autenticidade.
              </p>
            )}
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
                pl-10 pr-4 py-3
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

        {wholesale && rules && !rules.enabled && (
          <div role="status" className="mb-6 rounded-xl border border-white/15 p-4 text-sm">
            O atacado não está disponível no momento.{" "}
            <Link href="/catalog" className="text-[var(--gold)] underline underline-offset-4">
              Ver o catálogo
            </Link>
          </div>
        )}
        {wholesale && (
          <div className="mb-6 space-y-3 empty:hidden">
            <WholesaleStatus />
            <PreparationNotice
              days={
                rules
                  ? { min: rules.preparationMinDays, max: rules.preparationMaxDays }
                  : null
              }
            />
          </div>
        )}

        {/* TOOLBAR */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-8 overflow-hidden">
          <div role="status" className="order-last md:order-none text-xs text-white/60 whitespace-nowrap shrink-0">
            {status === "ready"
              ? `${filtered.length} ${filtered.length === 1 ? "produto" : "produtos"}${
                  collection ? ` em ${collection.name}` : ""
                }`
              : "\u00a0"}
          </div>

          {/* CATEGORIAS COM SCROLL HORIZONTAL NATIVO */}
          <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-hide snap-x w-full md:w-auto">
            <button
              onClick={() =>
                filters.collection
                  ? navigate({ category: "all", bestSellers: false, collection: "" })
                  : update({ category: "all", bestSellers: false })
              }
              className={`min-h-11 px-5 rounded-full border whitespace-nowrap snap-start transition text-xs md:text-sm ${
                filters.category === "all" && !filters.bestSellers && !collection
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

        {/* COLEÇÕES, FILTROS E ORDENAÇÃO: uma fileira só no computador */}
        <div className="-mt-4 mb-8 md:-mt-6 md:mb-10 md:flex md:flex-wrap md:items-center md:gap-3">
        <div className="flex items-center gap-2 md:contents">
          <button
            type="button"
            aria-expanded={showFilters}
            aria-controls="catalog-filters"
            aria-label="Filtrar e ordenar"
            onClick={() => setShowFilters((value) => !value)}
            className={`inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-xs text-white/90 md:hidden ${
              hiddenFilters ? "border-[var(--gold)]" : "border-white/20"
            }`}
          >
            <SlidersHorizontal size={16} aria-hidden />
            Filtrar
          </button>
          <div
            ref={collectionStrip}
            role="group"
            aria-label="Coleções"
            className="-mr-4 flex min-w-0 gap-2 overflow-x-auto overscroll-x-contain py-1 pl-0.5 pr-4 scrollbar-hide md:mr-0 md:flex-wrap md:overflow-visible md:p-0"
          >
            {COLLECTIONS.map(({ slug, name }) => {
              const active = filters.collection === slug;
              return (
                <button
                  key={slug}
                  type="button"
                  aria-pressed={active}
                  onClick={() => navigate({ collection: active ? "" : slug })}
                  className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-xs transition-colors md:text-sm ${
                    active
                      ? "border-[var(--gold)] bg-[var(--gold)] font-semibold text-black"
                      : "border-white/15 bg-black text-white/80 hover:border-[var(--gold)] hover:text-white"
                  }`}
                >
                  {name}
                  {active && <X size={14} aria-hidden />}
                </button>
              );
            })}
          </div>
        </div>
        <div
          id="catalog-filters"
          className={`${showFilters ? "grid" : "hidden"} mt-3 grid-cols-1 min-[360px]:grid-cols-2 gap-3 md:contents`}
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
          {!madeToOrder && (
            <label className="flex min-h-11 items-center gap-2 px-1 text-sm text-white/80">
              <input
                type="checkbox"
                checked={filters.onlyAvailable}
                onChange={(e) => update({ onlyAvailable: e.target.checked })}
                className="h-4 w-4 accent-[var(--gold)]"
              />
              Só disponíveis
            </label>
          )}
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
              {collection
                ? onlyCollection
                  ? `Ainda não há produtos em ${collection.name}.`
                  : `Nenhum produto de ${collection.name} com estes filtros.`
                : "Nenhum produto encontrado para esta busca ou categoria."}
            </p>
            {collection && !onlyCollection && (
              <button
                type="button"
                onClick={() =>
                  update({ ...parseFilters(new URLSearchParams(), []), collection: collection.slug })
                }
                className="mt-6 min-h-11 rounded-full bg-[var(--gold)] px-6 text-xs font-semibold uppercase tracking-widest text-black"
              >
                Ver toda a coleção
              </button>
            )}
            <button
              onClick={clearFilters}
              className="mt-6 min-h-11 px-6 py-2 text-xs tracking-widest uppercase border border-white/20 rounded-full hover:bg-white/5 transition"
            >
              {collection ? "Ver todos os produtos" : "Limpar Filtros"}
            </button>
          </div>
        )}

        {/* GRID */}
        <h2 className="sr-only">Produtos</h2>
        {wholesale && rules?.enabled && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((product, index) => (
              <div
                key={product.id}
                className={
                  index < 3
                    ? undefined
                    : "[content-visibility:auto] [contain-intrinsic-size:auto_520px]"
                }
              >
                <WholesaleCard
                  product={product}
                  image={resolveImage(product.image)}
                  priority={index < 2}
                />
              </div>
            ))}
          </div>
        )}
          <div
            hidden={wholesale}
            className={
              wholesale
                ? undefined
                : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-3 md:gap-x-6 gap-y-7 md:gap-y-10"
            }
          >
          {(wholesale ? [] : filtered).map((product, index) => {
            const imageUrl = resolveImage(product.image);
            const productGallery = getImages(product);

            const totalStock = availableUnits(product);

            return (
              <div key={product.id} className={index < 4 ? undefined : "max-md:[content-visibility:auto] max-md:[contain-intrinsic-size:auto_360px]"}>
              <Reveal delay={Math.min(index, 8) * 0.03}>
                <ProductCard
                  // As primeiras imagens são o maior conteúdo da primeira tela.
                  priority={index < 2}
                  sizes="(max-width:767px) 46vw, (max-width:1023px) 30vw, (max-width:1279px) 23vw, 280px"
                  id={product.id}
                  slug={product.slug}
                  image={imageUrl}
                  images={productGallery} // 🔥 Repassando as mídias para as setas internas do Card funcionarem no Catálogo
                  name={product.name}
                  price={product.price}
                  oldPrice={product.oldPrice ?? undefined}
                  stock={totalStock}
                  maxQuantity={product.maxQuantity}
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
              </div>
            );
          })}
        </div>
      </div>

      {wholesale && <MiniBag />}

      {selectedProduct && (
        <ProductQuickView
          product={selectedProduct}
          onClose={() => setSelectedProduct(null)}
        />
      )}
    </div>
  );
}