"use client";

import Image from "next/image";
import Link from "next/link";
import { ShoppingBag, Eye, ChevronLeft, ChevronRight } from "lucide-react";
import { useCart } from "@/store/cart";
import { useRef, useState } from "react";
import FavoriteButton from "@/components/favorites/FavoriteButton";
import { errorMessage, notify } from "@/store/toast";
import { API_URL } from "@/lib/api";

type Variant = {
  id: string;
  size: string;
  stock: number;
};

type Props = {
  id: string;
  slug?: string;
  image: string;
  images?: string[];
  name: string;
  price: number;
  oldPrice?: number;
  badge?: string;
  highlight?: boolean;
  stock?: number;
  variants?: Variant[];
  onQuickView?: () => void;
  /** Carrega a imagem de imediato (itens da primeira tela). */
  priority?: boolean;
};

function brl(v: number) {
  return v.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function resolveImage(url: string) {
  if (!url) return "";
  if (url.startsWith("http")) return url;
  if (url.startsWith("/images")) return url;
  const normalizedPath = url.startsWith("/") ? url : `/${url}`;
  return `${API_URL}${normalizedPath}`;
}

export default function ProductCard({
  id,
  slug,
  image,
  images,
  name,
  price,
  oldPrice,
  badge,
  stock,
  variants,
  onQuickView,
  priority = false,
}: Props) {
  const addItem = useCart((s) => s.addItem);
  const cardRef = useRef<HTMLDivElement>(null);
  const [imgIndex, setImgIndex] = useState(0);

  const imgs = [
    resolveImage(image),
    ...(images && images.length > 0
      ? images.map((img) => resolveImage(img))
      : []),
  ].filter((img, index, arr) => Boolean(img) && arr.indexOf(img) === index);

  const discount =
    oldPrice && oldPrice > price
      ? Math.round(((oldPrice - price) / oldPrice) * 100)
      : null;

  const productUrl = slug ? `/product/${slug}` : "#";
  const frameRef = useRef<number | null>(null);

  function handleMove(e: React.MouseEvent) {
    if (typeof window !== "undefined" && window.innerWidth < 768) return;
    if (frameRef.current) return;

    frameRef.current = requestAnimationFrame(() => {
      const card = cardRef.current;
      if (!card) return;

      const rect = card.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;

      card.style.setProperty("--x", `${x}px`);
      card.style.setProperty("--y", `${y}px`);

      frameRef.current = null;
    });
  }

  function nextImage(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setImgIndex((prev) => (prev + 1) % imgs.length);
  }

  function prevImage(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    setImgIndex((prev) => (prev - 1 + imgs.length) % imgs.length);
  }

  const hasVariants = Array.isArray(variants) && variants.length > 0;
  // Em produto com tamanhos, a disponibilidade é a soma dos tamanhos.
  const units = hasVariants
    ? variants!.reduce((total, variant) => total + Math.max(0, variant.stock), 0)
    : stock;
  const soldOut = units !== undefined && units <= 0;
  const [adding, setAdding] = useState(false);

  /** Seleção rápida: adiciona o tamanho tocado, com o estoque dele. */
  async function addSize(variant: Variant) {
    if (adding) return;
    setAdding(true);
    try {
      await addItem({
        id,
        name,
        price,
        oldPrice,
        image,
        variantId: variant.id,
        size: variant.size,
        available: variant.stock,
      });
      notify.success(`${name}, tamanho ${variant.size}, foi para a sacola.`, {
        label: "Ver sacola",
        href: "/cart",
      });
    } catch (error) {
      notify.error(errorMessage(error, "Não foi possível adicionar à sacola."));
    } finally {
      setAdding(false);
    }
  }

  async function handleAddToCart(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();

    if (hasVariants) {
      if (onQuickView) {
        onQuickView();
        return;
      }
      if (slug) {
        window.location.href = `/product/${slug}`;
        return;
      }
      return;
    }

    setAdding(true);
    try {
      await addItem({
        id,
        name,
        price,
        oldPrice,
        image,
        available: units,
      });
      notify.success(`${name} foi para a sacola.`, { label: "Ver sacola", href: "/cart" });
    } catch (error) {
      notify.error(errorMessage(error, "Não foi possível adicionar à sacola."));
    } finally {
      setAdding(false);
    }
  }

  return (
    <div
      ref={cardRef}
      onMouseMove={handleMove}
      className="group relative flex h-full flex-col bg-transparent"
    >
      {/* CARD CONTAINER */}
      <div
        className="relative overflow-hidden rounded-2xl
                    bg-white/[0.02] border border-white/10
                    transition-all duration-500
                    group-hover:border-[var(--gold)]/30
                    group-hover:shadow-[0_10px_40px_rgba(212,175,55,0.15)]"
      >
        {/* GLOW EFFECT */}
        <div
          className="pointer-events-none absolute inset-0 z-10 opacity-0 group-hover:opacity-100 transition duration-700"
          style={{
            background:
              "radial-gradient(circle at var(--x) var(--y), rgba(212,175,55,0.15), transparent 60%)",
          }}
        />

        {/* IMAGE AREA */}
        {onQuickView ? (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onQuickView();
            }}
            className="block w-full text-left"
          >
            <div className="relative aspect-[3/4] overflow-hidden">
              <div className="absolute inset-0">
                <Image
                  src={imgs[imgIndex] || "/images/placeholder.jpg"}
                  alt={name}
                  fill
                  sizes="(max-width:768px) 80vw, (max-width:1200px) 30vw, 20vw"
                  loading={priority ? "eager" : "lazy"}
                  fetchPriority={priority && imgIndex === 0 ? "high" : "auto"}
                  decoding="async"
                  draggable={false}
                  className="object-cover object-center transition-transform duration-[1000ms] ease-out group-hover:scale-105"
                />
              </div>
              <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60 group-hover:opacity-90 transition duration-500" />
            </div>
          </button>
        ) : (
          <Link href={productUrl} className="block w-full">
            <div className="relative aspect-[3/4] overflow-hidden">
              <div className="absolute inset-0">
                <Image
                  src={imgs[imgIndex] || "/images/placeholder.jpg"}
                  alt={name}
                  fill
                  sizes="(max-width:768px) 80vw, (max-width:1200px) 30vw, 20vw"
                  loading={priority ? "eager" : "lazy"}
                  fetchPriority={priority && imgIndex === 0 ? "high" : "auto"}
                  decoding="async"
                  draggable={false}
                  className="object-cover object-center transition-transform duration-[1000ms] ease-out group-hover:scale-105"
                />
              </div>
              <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-60 group-hover:opacity-90 transition duration-500" />
            </div>
          </Link>
        )}

        {/* STOCK STATUS BADGE */}
        {units !== undefined && units <= 2 && (
          <div className="absolute bottom-3 left-3 z-30 pointer-events-none">
            {units <= 0 ? (
              <span className="inline-flex items-center px-3 py-1.5 text-[11px] uppercase tracking-[0.2em] rounded-full border border-white/15 bg-black/70 text-white/70 backdrop-blur-md whitespace-nowrap shadow-lg font-medium">
                Produto esgotado
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] uppercase tracking-[0.2em] rounded-full border border-orange-400/30 bg-orange-500/20 text-orange-300 backdrop-blur-md whitespace-nowrap shadow-lg font-bold">
                🔥 Últimas unidades
              </span>
            )}
          </div>
        )}

        {/* SETAS DE NAVEGAÇÃO DE IMAGENS */}
        {imgs.length > 1 && (
          <>
            <button
              onClick={prevImage}
              aria-label="Imagem anterior"
              className="absolute left-2 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center text-white transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:!opacity-100 hover:bg-black hover:border-[var(--gold)] hover:text-[var(--gold)]"
            >
              <ChevronLeft size={16} />
            </button>

            <button
              onClick={nextImage}
              aria-label="Próxima imagem"
              className="absolute right-2 top-1/2 -translate-y-1/2 z-20 w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center text-white transition-opacity [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:!opacity-100 hover:bg-black hover:border-[var(--gold)] hover:text-[var(--gold)]"
            >
              <ChevronRight size={16} />
            </button>
          </>
        )}

        {/* 🔥 BADGES REDESENHADAS: Empilhamento vertical ultracompacto que NÃO cobre o rosto das modelos */}
        {(badge || discount) && (
          <div className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1 z-20 pointer-events-none">
            {discount && (
              <span className="px-2 py-0.5 text-[11px] uppercase tracking-[0.2em] bg-[var(--gold)] text-black rounded-full font-bold shadow-md whitespace-nowrap">
                {discount}% OFF
              </span>
            )}
            {badge && (
              <span className="px-2 py-0.5 text-[11px] uppercase tracking-[0.2em] bg-black/60 text-white/90 border border-white/20 rounded-full font-medium backdrop-blur-md whitespace-nowrap">
                {badge}
              </span>
            )}
          </div>
        )}

        {slug && (
          <FavoriteButton
            product={{ id, slug, name, price, image: resolveImage(image) }}
            className="absolute right-2 top-2 z-20"
          />
        )}

        {/* QUICK VIEW BUTTON */}
        {onQuickView && (
          <div className="absolute top-[3.75rem] right-2 z-20 hidden md:block transition-opacity duration-300 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100">
            <button
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onQuickView();
              }}
              aria-label="Visualização rápida"
              className="w-11 h-11 rounded-full bg-black/50 backdrop-blur-md border border-white/20 flex items-center justify-center text-white hover:bg-[var(--gold)] hover:text-black transition-colors shadow-lg"
            >
              <Eye size={16} />
            </button>
          </div>
        )}

        {/* TAMANHOS: ao passar o mouse; no toque, "Ver opções" abre a escolha. */}
        {hasVariants && !soldOut && (
          <div
            role="group"
            aria-label={`Adicionar ${name} por tamanho`}
            className="absolute inset-x-2 bottom-2 z-30 hidden flex-wrap justify-center gap-1.5 rounded-xl bg-black/75 p-2 opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:hover)]:flex"
          >
            {variants!.map((variant) => (
              <button
                key={variant.id}
                type="button"
                disabled={variant.stock <= 0 || adding}
                aria-label={`Tamanho ${variant.size}`}
                onClick={() => void addSize(variant)}
                className="h-9 min-w-9 rounded-full border border-white/25 px-2 text-xs text-white hover:border-[var(--gold)] hover:bg-[var(--gold)] hover:text-black disabled:cursor-not-allowed disabled:line-through disabled:opacity-40"
              >
                {variant.size}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* PRODUCT INFO / DETAILS */}
      <div className="mt-3.5 px-1 flex flex-col flex-grow bg-transparent">
        <p className="text-[11px] uppercase tracking-[0.35em] text-white/60 font-medium">
          Blackstore
        </p>

        <Link href={productUrl} className="mt-1.5 flex-grow">
          <h3 className="text-xs md:text-sm tracking-wider uppercase text-white/90 line-clamp-2 group-hover:text-[var(--gold)] transition-colors">
            {name}
          </h3>
        </Link>

        <div className="mt-2.5 flex items-center gap-2.5">
          {oldPrice && oldPrice > price && (
            <p className="text-[11px] text-white/60 line-through">
              {brl(oldPrice)}
            </p>
          )}

          <p className="text-sm md:text-base font-semibold text-[var(--gold)]">
            {brl(price)}
          </p>
        </div>

        <button
          type="button"
          onClick={handleAddToCart}
          disabled={soldOut || adding}
          aria-label={`${soldOut ? "Esgotado" : hasVariants ? "Ver opções de" : "Comprar"} ${name}`}
          className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--gold)]/60 px-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--gold)] transition-colors hover:bg-[var(--gold)] hover:text-black active:scale-[0.98] disabled:cursor-not-allowed disabled:border-white/15 disabled:text-white/60 disabled:hover:bg-transparent"
        >
          <ShoppingBag size={14} />
          {soldOut ? "Esgotado" : adding ? "Adicionando..." : hasVariants ? "Ver opções" : "Comprar"}
        </button>
      </div>
    </div>
  );
}
