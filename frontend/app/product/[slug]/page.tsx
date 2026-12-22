"use client";

import Image from "next/image";
import { use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ShoppingBag, AlertCircle } from "lucide-react";
import { useCart } from "@/store/cart";
import { motion } from "framer-motion";
import { API_URL } from "@/lib/api";
import { parseProduct, type Product, type Variant } from "@/lib/parseProduct";
import { errorMessage, notify } from "@/store/toast";

type Props = {
  params: Promise<{
    slug: string;
  }>;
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

export default function ProductPage({ params }: Props) {
  const { slug } = use(params);
  const addItem = useCart((s) => s.addItem);

  const [result, setResult] = useState<LoadResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<Variant | null>(null);
  const [selectedImage, setSelectedImage] = useState<string>("");
  const [sizeError, setSizeError] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  // Um resultado de outro slug conta como "carregando".
  const current = result?.slug === slug ? result : null;
  const product = current?.status === "ready" ? current.product : null;

  function resolveImage(url: string) {
    if (!url) return "";
    if (url.startsWith("http")) return url;
    if (url.startsWith("/images")) return url;

    const normalizedPath = url.startsWith("/") ? url : `/${url}`;
    return `${process.env.NEXT_PUBLIC_API_URL}${normalizedPath}`;
  }

  useEffect(() => {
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

        const mainImage = resolveImage(data.image);
        const mediaImages = (data.medias ?? [])
          .map((media) => resolveImage(media.url))
          .filter(Boolean);

        setSelectedImage(mediaImages[0] || mainImage);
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
  }, [slug, attempt]);

  const galleryImages = useMemo(() => {
    if (!product) return [];

    const mainImage = resolveImage(product.image);
    const mediaImages = (product.medias ?? [])
      .map((media) => resolveImage(media.url))
      .filter(Boolean);

    const merged = [mainImage, ...mediaImages].filter(Boolean);
    return Array.from(new Set(merged));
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

  const imageUrl = selectedImage || resolveImage(product.image);
  const hasVariants =
    Array.isArray(product.variants) && product.variants.length > 0;

  // LÓGICA DE ESTOQUE CORRIGIDA
  const totalStock = hasVariants
    ? product.variants!.reduce((acc, v) => acc + v.stock, 0)
    : product.stock;

  const isCompletelyOutOfStock = totalStock <= 0;
  const isSelectedOutOfStock = selectedVariant
    ? selectedVariant.stock <= 0
    : false;
  const isDisabled = isCompletelyOutOfStock || isSelectedOutOfStock;
  // Teto da quantidade: o do tamanho escolhido ou, sem tamanhos, o do produto.
  const available = hasVariants ? selectedVariant?.stock : product.stock;
  const maxQuantity = Math.max(1, available ?? totalStock);

  function getButtonText() {
    if (adding) return "Adicionando...";
    if (isCompletelyOutOfStock) return "Esgotado";
    if (isSelectedOutOfStock) return "Tamanho Esgotado";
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
          price: product!.price,
          image: imageUrl,
          variantId: selectedVariant?.id,
          size: selectedVariant?.size,
          available,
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
    <section className="relative min-h-screen bg-black text-white pb-32 lg:pb-20">
      <div className="absolute inset-0 bg-gradient-to-b from-black via-[#0b0906] to-black pointer-events-none" />
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(212,175,55,0.08),transparent_60%)] pointer-events-none" />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 md:px-8 pt-2 pb-24 md:pt-8 grid grid-cols-1 lg:grid-cols-2 gap-10 md:gap-16 items-start">
        {/* GALERIA */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col gap-4 md:gap-6 lg:sticky lg:top-32"
        >
          <div className="relative aspect-[4/5] w-full rounded-2xl overflow-hidden border border-white/10 bg-white/[0.02]">
            <Image
              key={imageUrl}
              src={imageUrl || "/images/placeholder.png"}
              alt={product.name}
              fill
              className="object-cover transition duration-700 hover:scale-[1.04]"
              sizes="(max-width: 1023px) 100vw, 50vw"
              priority
              fetchPriority="high"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent pointer-events-none" />
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-4 gap-3">
            {(galleryImages.length ? galleryImages : [imageUrl]).map(
              (img, i) => (
                <button
                  key={`${img}-${i}`}
                  type="button"
                  onClick={() => setSelectedImage(img)}
                  className={`
                  relative aspect-square rounded-xl overflow-hidden border transition cursor-pointer bg-white/[0.02]
                  ${
                    imageUrl === img
                      ? "border-[var(--gold)] opacity-100 ring-1 ring-[var(--gold)]/50"
                      : "border-white/10 opacity-60 hover:opacity-100 hover:border-white/30"
                  }
                `}
                >
                  <Image
                    src={img || "/images/placeholder.png"}
                    alt={`${product.name} ${i + 1}`}
                    fill
                    sizes="96px"
                    className="object-cover"
                  />
                </button>
              ),
            )}
          </div>
        </motion.div>

        {/* CONTEÚDO */}
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex flex-col"
        >
          <p className="uppercase text-[11px] tracking-[0.45em] text-white/60">
            Blackstore Collection
          </p>

          <h1 className="mt-3 text-3xl md:text-5xl font-light leading-tight">
            {product.name}
          </h1>

          <div className="mt-8 flex items-center gap-4 border-b border-white/10 pb-8">
            {product.oldPrice && product.oldPrice > product.price && (
              <span className="text-white/60 line-through text-lg md:text-xl">
                R${" "}
                {product.oldPrice.toLocaleString("pt-BR", {
                  minimumFractionDigits: 2,
                })}
              </span>
            )}
            <span className="text-3xl md:text-4xl font-semibold text-[var(--gold)]">
              R${" "}
              {product.price.toLocaleString("pt-BR", {
                minimumFractionDigits: 2,
              })}
            </span>
          </div>

          {product.description && (
            <div className="mt-8">
              <p className="text-xs uppercase tracking-widest text-white/60 mb-3">
                Detalhes
              </p>
              <p className="text-white/70 max-w-md leading-relaxed text-sm md:text-base whitespace-pre-wrap">
                {product.description}
              </p>
            </div>
          )}

          {/* VARIANTES */}
          {hasVariants && (
            <div className="mt-10" id="variants-section">
              <div className="flex items-center gap-3 mb-4">
                <p className="text-[11px] uppercase tracking-[0.4em] text-white/65">
                  Escolha o tamanho
                </p>
                {sizeError && (
                  <span className="text-red-400 text-[11px] flex items-center gap-1 uppercase tracking-widest animate-pulse">
                    <AlertCircle size={12} /> Obrigatório
                  </span>
                )}
              </div>

              <div
                className={`flex gap-3 flex-wrap p-1 rounded-2xl transition-all duration-300 ${sizeError ? "bg-red-500/10 ring-1 ring-red-500/50" : ""}`}
              >
                {product.variants!.map((v) => {
                  const disabled = v.stock <= 0;

                  return (
                    <button
                      key={v.id}
                      disabled={disabled}
                      onClick={() => {
                        setSelectedVariant(v);
                        setSizeError(false);
                        setFeedback(null);
                        setQuantity((value) => Math.min(value, Math.max(1, v.stock)));
                      }}
                      className={`
                        min-w-[3rem] h-12 px-4 rounded-full border text-sm font-medium
                        flex items-center justify-center
                        transition-all duration-200
                        ${
                          selectedVariant?.id === v.id
                            ? "bg-[var(--gold)] text-black border-[var(--gold)] shadow-[0_0_15px_rgba(212,175,55,0.4)]"
                            : "border-white/20 text-white hover:border-white/60 bg-black/50"
                        }
                        ${disabled ? "opacity-30 cursor-not-allowed bg-transparent" : ""}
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
            <div className="mt-8">
              <p className="text-[11px] uppercase tracking-[0.4em] text-white/60 mb-3">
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
                {hasVariants && !selectedVariant ? (
                  <span className="text-xs text-white/60">Escolha o tamanho primeiro</span>
                ) : (
                  available !== undefined &&
                  available <= 3 && (
                    <span className="text-xs text-orange-300">
                      {available === 1 ? "Última unidade" : `Restam ${available} unidades`}
                    </span>
                  )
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

          {/* CTA DESKTOP */}
          <div className="hidden lg:flex mt-10 flex-col gap-3">
            <button
              onClick={handleAddToCart}
              disabled={isDisabled || adding}
              className={`
                flex-1
                inline-flex items-center justify-center gap-3
                px-10 py-4 rounded-full
                uppercase tracking-[0.35em] text-xs font-medium
                transition-all duration-300
                ${
                  isCompletelyOutOfStock || isSelectedOutOfStock
                    ? "bg-white/10 text-white/60 border border-white/10 cursor-not-allowed"
                    : "bg-[var(--gold)] text-black shadow-[0_10px_30px_rgba(212,175,55,0.25)] hover:scale-[1.02] active:scale-[0.98]"
                }
              `}
            >
              <ShoppingBag size={18} />
              {getButtonText()}
            </button>

            <a
              href="https://wa.me/5562994694804"
              target="_blank"
              rel="noopener noreferrer"
              className="
                flex-1
                inline-flex items-center justify-center
                px-10 py-4 rounded-full
                border border-white/20 bg-white/[0.02]
                uppercase tracking-[0.35em] text-xs text-white/90
                hover:border-[var(--gold)] hover:text-[var(--gold)]
                transition-all duration-300
              "
            >
              Dúvidas? WhatsApp
            </a>
          </div>

          <div className="mt-14 border-t border-white/10 pt-6 space-y-3 text-xs md:text-sm text-white/65 tracking-wide">
            <p>✦ Frete calculado pelo CEP</p>
            <p>✦ PIX ou cartão via PagBank</p>
            <p>✦ Atendimento pelo WhatsApp</p>
          </div>
        </motion.div>
      </div>

      {/* 🔥 BARRA FIXA MOBILE (APP FEEL) */}
      <div className="fixed bottom-0 left-0 w-full bg-black/95 backdrop-blur-xl border-t border-white/10 p-4 pb-safe flex items-center justify-between lg:hidden z-50 shadow-[0_-10px_40px_rgba(0,0,0,0.8)]">
        <div className="flex flex-col">
          {product.oldPrice && product.oldPrice > product.price && (
            <span className="text-white/60 line-through text-[11px]">
              R${" "}
              {product.oldPrice.toLocaleString("pt-BR", {
                minimumFractionDigits: 2,
              })}
            </span>
          )}
          <span className="text-[var(--gold)] font-semibold text-lg leading-none">
            R${" "}
            {product.price.toLocaleString("pt-BR", {
              minimumFractionDigits: 2,
            })}
          </span>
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
