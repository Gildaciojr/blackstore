"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ShoppingBag, AlertCircle } from "lucide-react";
import { useCart } from "@/store/cart";
import { availableUnits } from "@/lib/commerce";
import ProductGallery from "@/components/product/ProductGallery";
import ProductReviews from "@/components/product/ProductReviews";
import ProductSuggestions from "@/components/product/ProductSuggestions";
import FavoriteButton from "@/components/favorites/FavoriteButton";
import { useFreshOnReuse } from "@/hooks/useFreshOnReuse";
import { API_URL } from "@/lib/api";
import { parseProduct, type Product, type Variant } from "@/lib/parseProduct";
import { errorMessage, notify } from "@/store/toast";
import { brl, MAX_LINE_QUANTITY, priceRange } from "@/lib/commerce";
import { STORE_WHATSAPP_URL } from "@/lib/whatsapp";
import { useCommerce } from "@/store/commerce";
import PreparationNotice from "@/components/commerce/PreparationNotice";

type Props = {
  slug: string;
  /** Lido no servidor; `null` quando a API não respondeu a tempo. */
  initialProduct: Product | null;
  renderedAt: number;
};

const REQUEST_TIMEOUT_MS = 10_000;

type LoadResult =
  | { slug: string; status: "ready"; product: Product }
  | { slug: string; status: "not-found" }
  | { slug: string; status: "error" };

/**
 * Retorna null quando o produto não existe. A API responde 200 com corpo
 * vazio para um slug desconhecido, por isso o corpo é lido como texto.
 */
async function fetchProduct(
  slug: string,
  signal: AbortSignal,
): Promise<Product | null> {
  const response = await fetch(`${API_URL}/products/${slug}`, { signal });

  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Erro na API (${response.status})`);

  const body = await response.text();
  if (!body) return null;

  const data: unknown = JSON.parse(body);
  if (data === null) return null;

  const product = parseProduct(data);
  if (!product) throw new Error("Resposta inválida da API");

  return product;
}

function resolveImage(url: string) {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  if (url.startsWith("/images")) return url;

  const normalizedPath = url.startsWith("/") ? url : `/${url}`;
  return `${process.env.NEXT_PUBLIC_API_URL}${normalizedPath}`;
}

/** Primeira foto da galeria: a das mídias, se houver, ou a capa. */
function firstImage(product: Product) {
  const medias = (product.medias ?? []).map((media) => resolveImage(media.url)).filter(Boolean);
  return medias[0] || resolveImage(product.image);
}

export default function ProductView({ slug, initialProduct, renderedAt }: Props) {
  const addItem = useCart((s) => s.addItem);
  const rules = useCommerce((s) => s.rules);

  const [result, setResult] = useState<LoadResult | null>(
    initialProduct ? { slug, status: "ready", product: initialProduct } : null,
  );
  const reused = useFreshOnReuse(renderedAt);
  const [attempt, setAttempt] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<Variant | null>(null);
    const [sizeError, setSizeError] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Um resultado de outro slug conta como "carregando".
  const current = result?.slug === slug ? result : null;
  const product = current?.status === "ready" ? current.product : null;

  useEffect(() => {
    // O servidor já entregou o produto: não repete a consulta.
    if (initialProduct && !reused && attempt === 0) return;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    let active = true;

    async function loadProduct() {
      try {
        const data = await fetchProduct(slug, controller.signal);
        if (!active) return;

        if (!data) {
          setResult({ slug, status: "not-found" });
          return;
        }

        setResult({ slug, status: "ready", product: data });
        setSelectedVariant(null);
        setQuantity(1);
        setFeedback(null);

      } catch (error) {
        if (!active) return;

        console.error("Erro ao carregar produto:", error);
        setResult({ slug, status: "error" });
      } finally {
        clearTimeout(timeout);
      }
    }

    loadProduct();

    return () => {
      active = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [slug, attempt, initialProduct, reused]);

  const galleryImages = useMemo(() => {
    if (!product) return [];

    // A foto de abertura vem primeiro; as demais seguem sem repetir.
    const others = [product.image, ...(product.medias ?? []).map((media) => media.url)]
      .map(resolveImage)
      .filter(Boolean);
    return Array.from(new Set([firstImage(product), ...others]));
  }, [product]);

  if (current?.status === "not-found" || current?.status === "error") {
    const isNotFound = current.status === "not-found";

    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-black px-6 pt-24 pb-16 text-center">
        <AlertCircle className="w-10 h-10 mb-4 text-[var(--gold)]" />
        <h1 className="text-2xl md:text-3xl font-light text-white">
          {isNotFound
            ? "Produto não encontrado"
            : "Não foi possível carregar o produto"}
        </h1>
        <p className="mt-3 max-w-sm text-sm text-white/60">
          {isNotFound
            ? "Esta peça não existe ou não está mais disponível."
            : "Verifique sua conexão e tente novamente em instantes."}
        </p>

        <div className="mt-8 flex w-full max-w-xs flex-col gap-3 sm:max-w-md sm:flex-row">
          {!isNotFound && (
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setAttempt((value) => value + 1);
              }}
              className="flex-1 rounded-full bg-[var(--gold)] px-8 py-4 text-xs font-medium uppercase tracking-[0.25em] text-black"
            >
              Tentar novamente
            </button>
          )}
          <Link
            href="/catalog"
            className="flex-1 rounded-full border border-white/20 px-8 py-4 text-xs uppercase tracking-[0.25em] text-white/90 hover:border-[var(--gold)] hover:text-[var(--gold)]"
          >
            Ver catálogo
          </Link>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-black text-white/60">
        <div className="w-8 h-8 border-2 border-[var(--gold)] border-t-transparent rounded-full animate-spin mb-4"></div>
        <p className="text-xs uppercase tracking-widest">
          Carregando coleção...
        </p>
      </div>
    );
  }

  const imageUrl = firstImage(product);
  const hasVariants =
    Array.isArray(product.variants) && product.variants.length > 0;

  // A API informa só se a peça pode ser comprada (zero = não), nunca a quantidade.
  const totalStock = hasVariants
    ? product.variants!.reduce((acc, v) => acc + v.stock, 0)
    : product.stock;

  const isCompletelyOutOfStock = totalStock <= 0;
  const isSelectedOutOfStock = selectedVariant
    ? selectedVariant.stock <= 0
    : false;
  const isDisabled = isCompletelyOutOfStock || isSelectedOutOfStock;
  // Com a venda sob encomenda desligada, o estoque limita o contador.
  const limit = availableUnits(selectedVariant ?? product);
  const maxQuantity =
    hasVariants && !selectedVariant
      ? MAX_LINE_QUANTITY
      : Math.max(1, Math.min(limit ?? MAX_LINE_QUANTITY, MAX_LINE_QUANTITY));
  const range = priceRange(product);
  const unitPrice = selectedVariant ? (selectedVariant.price ?? product.price) : range.min;
  const startingAt = !selectedVariant && range.varies;
  const wholesalePrice = selectedVariant
    ? selectedVariant.wholesalePrice
    : product.wholesalePrice;

  function getButtonText() {
    if (adding) return "Adicionando...";
    if (isCompletelyOutOfStock) return "Indisponível";
    if (isSelectedOutOfStock) return "Tamanho indisponível";
    return "Adicionar ao carrinho";
  }

  async function handleAddToCart() {
    if (hasVariants && !selectedVariant) {
      setSizeError(true);
      setTimeout(() => setSizeError(false), 3000);

      // Leva o cliente até os tamanhos, em qualquer altura de tela.
      document
        .getElementById("variants-section")
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }

    if (isDisabled || adding) return;

    setAdding(true);
    setFeedback(null);

    try {
      await addItem(
        {
          id: product!.id,
          name: product!.name,
          price: unitPrice,
          image: imageUrl,
          variantId: selectedVariant?.id,
          size: selectedVariant?.size,
          available: isDisabled ? 0 : availableUnits(selectedVariant ?? product!),
        },
        quantity,
      );

      const text = `${quantity} × ${product!.name}${
        selectedVariant ? ` (tamanho ${selectedVariant.size})` : ""
      } na sacola.`;
      setFeedback({ ok: true, text });
      notify.success(text, { label: "Ver sacola", href: "/cart" });
    } catch (error) {
      const text = errorMessage(error, "Não foi possível adicionar à sacola.");
      setFeedback({ ok: false, text });
      notify.error(text);
    } finally {
      setAdding(false);
    }
  }

  return (
    <section className="relative min-h-screen bg-black text-white pb-10 lg:pb-20">
      <div className="absolute inset-0 bg-gradient-to-b from-black via-[#0b0906] to-black pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(212,175,55,0.04),transparent_60%)] pointer-events-none" />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 md:px-8 pt-2 pb-10 md:pt-8 grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-10 lg:gap-14 items-start">
        {/* GALERIA */}
        <ProductGallery key={product.id} images={galleryImages} name={product.name} />

        {/* CONTEÚDO */}
        <div className="flex min-w-0 flex-col">
          <div className="flex items-start justify-between gap-3">
            <h1 className="min-w-0 break-words text-[1.75rem] md:text-4xl leading-tight">
              {product.name}
            </h1>
            <FavoriteButton
              product={{
                id: product.id,
                slug: product.slug,
                name: product.name,
                price: product.price,
                image: resolveImage(product.image),
              }}
              className="shrink-0"
            />
          </div>

          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 border-b border-white/10 pb-4 md:mt-4 md:pb-5">
            {product.oldPrice && product.oldPrice > unitPrice && (
              <span className="order-last text-white/60 line-through text-base">
                R${" "}
                {product.oldPrice.toLocaleString("pt-BR", {
                  minimumFractionDigits: 2,
                })}
              </span>
            )}
            {startingAt && <span className="text-sm text-white/65">a partir de</span>}
            <span data-product-price className="text-2xl md:text-3xl font-semibold text-[var(--gold)]">
              {brl(unitPrice)}
            </span>
          </div>

          {rules?.enabled && wholesalePrice !== null && wholesalePrice !== undefined && (
            <p className="mt-3 text-sm text-white/75">
              No atacado, a partir de {rules.wholesaleMinPieces} peças:{" "}
              <strong className="text-[var(--gold)]">{brl(wholesalePrice)}</strong> cada.{" "}
              <Link
                href={`/atacado?q=${encodeURIComponent(product.name)}`}
                className="underline underline-offset-4 hover:text-[var(--gold)]"
              >
                Comprar no atacado
              </Link>
            </p>
          )}

          {/* VARIANTES */}
          {hasVariants && (
            <div className="mt-5" id="variants-section">
              <div className="flex items-center gap-3 mb-4">
                <p className="text-xs uppercase tracking-[0.18em] text-white/75">
                  Escolha o tamanho
                </p>
                {selectedVariant && (
                  <span className="text-sm font-semibold text-[var(--gold)]">
                    {selectedVariant.size} selecionado
                  </span>
                )}
                {sizeError && (
                  <span className="text-red-400 text-[11px] flex items-center gap-1 uppercase tracking-widest animate-pulse">
                    <AlertCircle size={12} /> Obrigatório
                  </span>
                )}
              </div>

              <div
                className={`flex gap-2 flex-wrap -mx-1 p-1 rounded-2xl transition-all duration-300 ${sizeError ? "bg-red-500/10 ring-1 ring-red-500/50" : ""}`}
              >
                {product.variants!.map((v) => {
                  const disabled = v.stock <= 0;

                  return (
                    <button
                      key={v.id}
                      disabled={disabled}
                      aria-pressed={selectedVariant?.id === v.id}
                      title={disabled ? `Tamanho ${v.size} indisponível` : undefined}
                      onClick={() => {
                        setSelectedVariant(v);
                        setSizeError(false);
                        setFeedback(null);
                        setQuantity((value) =>
                          Math.min(value, Math.max(1, availableUnits(v) ?? value)),
                        );
                      }}
                      className={`
                        min-w-[3.25rem] h-12 px-4 rounded-lg border text-sm font-medium
                        flex items-center justify-center
                        transition-all duration-200
                        ${
                          selectedVariant?.id === v.id
                            ? "bg-[var(--gold)] text-black border-[var(--gold)] ring-2 ring-[var(--gold)] ring-offset-2 ring-offset-black font-bold"
                            : "border-white/20 text-white hover:border-white/60 bg-black/50"
                        }
                        ${disabled ? "relative overflow-hidden opacity-45 border-dashed cursor-not-allowed bg-transparent after:absolute after:left-1/2 after:top-1/2 after:h-px after:w-[140%] after:-translate-x-1/2 after:-rotate-45 after:bg-white/70" : ""}
                      `}
                    >
                      {v.size}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* QUANTIDADE */}
          {!isDisabled && (
            <div className="mt-5">
              <p className="text-xs uppercase tracking-[0.18em] text-white/75 mb-3">
                Quantidade
              </p>
              <div className="flex items-center gap-4">
                <div className="inline-flex items-center rounded-full border border-white/20">
                  <button
                    type="button"
                    aria-label="Diminuir quantidade"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                    className="h-11 w-11 text-lg disabled:opacity-30"
                  >
                    −
                  </button>
                  <output aria-live="polite" className="min-w-8 text-center text-sm">
                    {quantity}
                  </output>
                  <button
                    type="button"
                    aria-label="Aumentar quantidade"
                    disabled={quantity >= maxQuantity || (hasVariants && !selectedVariant)}
                    onClick={() => setQuantity((value) => Math.min(maxQuantity, value + 1))}
                    className="h-11 w-11 text-lg disabled:opacity-30"
                  >
                    +
                  </button>
                </div>
                {hasVariants && !selectedVariant && (
                  <span className="text-xs text-white/60">Escolha o tamanho primeiro</span>
                )}
              </div>
            </div>
          )}

          {feedback && (
            <p
              role={feedback.ok ? "status" : "alert"}
              className={`mt-5 text-sm ${feedback.ok ? "text-emerald-400" : "text-red-400"}`}
            >
              {feedback.text}{" "}
              {feedback.ok && (
                <Link href="/cart" className="font-medium text-[var(--gold)] underline underline-offset-4">
                  Ver sacola
                </Link>
              )}
            </p>
          )}

          <PreparationNotice className="mt-5" />

          {/* CTA DESKTOP */}
          <div className="hidden lg:flex mt-7 flex-col gap-3">
            <button
              onClick={handleAddToCart}
              disabled={isDisabled || adding}
              className={`bs-btn w-full ${
                isCompletelyOutOfStock || isSelectedOutOfStock
                  ? "border border-white/15 bg-white/5 text-white/70"
                  : "bs-btn-primary"
              }`}
            >
              <ShoppingBag size={18} />
              {getButtonText()}
            </button>

            <a
              href={STORE_WHATSAPP_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="bs-btn bs-btn-secondary w-full"
            >
              Dúvidas? WhatsApp
            </a>
          </div>

          {product.description && (
            <div className="mt-8 border-t border-white/10 pt-6">
              <p className="text-xs uppercase tracking-widest text-white/60 mb-3">
                Detalhes
              </p>
              <p className="text-white/70 max-w-md leading-relaxed text-sm md:text-base whitespace-pre-wrap">
                {product.description}
              </p>
            </div>
          )}

          <div className="mt-6 border-t border-white/10 pt-5 space-y-2 text-[13px] text-white/65">
            <p>Frete calculado pelo CEP</p>
            <p>PIX ou cartão via PagBank</p>
            <p>Atendimento pelo WhatsApp</p>
          </div>
        </div>
      </div>

      <ProductReviews key={`reviews-${product.id}`} productId={product.id} />

      <ProductSuggestions key={product.id} product={product} />

      {/* 🔥 BARRA FIXA MOBILE (APP FEEL) */}
      <div data-buybar className="fixed bottom-0 left-0 w-full gap-3 bg-black/95 backdrop-blur-xl border-t border-white/10 px-4 pt-3 pb-safe flex items-center justify-between lg:hidden z-50 shadow-[0_-10px_40px_rgba(0,0,0,0.8)]">
        <div className="flex flex-col">
          {product.oldPrice && product.oldPrice > unitPrice && (
            <span className="text-white/60 line-through text-[11px]">
              R${" "}
              {product.oldPrice.toLocaleString("pt-BR", {
                minimumFractionDigits: 2,
              })}
            </span>
          )}
          <span className="text-[var(--gold)] font-semibold text-lg leading-none">
            {startingAt && (
              <span className="mr-1 text-[11px] font-normal text-white/65">a partir de</span>
            )}
            {brl(unitPrice)}
          </span>
          {hasVariants && !isCompletelyOutOfStock && (
            <span className="mt-1 text-[11px] text-white/70">
              {selectedVariant ? `Tamanho ${selectedVariant.size}` : "Escolha o tamanho"}
            </span>
          )}
        </div>

        <button
          onClick={handleAddToCart}
              disabled={isDisabled || adding}
          className={`
            px-6 py-3.5 rounded-full
            uppercase tracking-[0.2em] text-[11px] font-medium
            transition-all duration-300 flex items-center gap-2
            ${
              isCompletelyOutOfStock || isSelectedOutOfStock
                ? "bg-white/10 text-white/65"
                : "bg-[var(--gold)] text-black shadow-[0_0_20px_rgba(212,175,55,0.3)] active:scale-95"
            }
          `}
        >
          {getButtonText()}
        </button>
      </div>
    </section>
  );
}
