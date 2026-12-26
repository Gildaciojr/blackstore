"use client";

import Image from "next/image";
import Link from "next/link";
import { ShoppingBag, Eye, ChevronLeft, ChevronRight } from "lucide-react";
import { useCart } from "@/store/cart";
import { availableUnits } from "@/lib/commerce";
import { useState } from "react";
import FavoriteButton from "@/components/favorites/FavoriteButton";
import { errorMessage, notify } from "@/store/toast";
import { API_URL } from "@/lib/api";
import { priceRange } from "@/lib/commerce";

type Variant = {
  id: string;
  size: string;
  stock: number;
  price?: number;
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
  /** Limite do estoque com a venda sob encomenda desligada. */
  maxQuantity?: number | null;
  variants?: Variant[];
  onQuickView?: () => void;
  /** Carrega a imagem de imediato (itens da primeira tela). */
  priority?: boolean;
  /** Largura ocupada pela foto, para o navegador baixar o tamanho certo. */
  sizes?: string;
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
  maxQuantity,
  variants,
  onQuickView,
  priority = false,
  sizes = "(max-width:639px) calc(64vw - 20px), (max-width:767px) 46vw, (max-width:1023px) 31vw, (max-width:1279px) 23vw, 280px",
}: Props) {
  const addItem = useCart((s) => s.addItem);
  const [imgIndex, setImgIndex] = useState(0);

  const imgs = [
    resolveImage(image),
    ...(images && images.length > 0
      ? images.map((img) => resolveImage(img))
      : []),
  ].filter((img, index, arr) => Boolean(img) && arr.indexOf(img) === index);

  const range = priceRange({ price, variants });
  const discount =
    oldPrice && oldPrice > range.min
      ? Math.round(((oldPrice - range.min) / oldPrice) * 100)
      : null;

  const productUrl = slug ? `/product/${slug}` : "#";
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
        price: variant.price ?? price,
        oldPrice,
        image,
        variantId: variant.id,
        size: variant.size,
        available: availableUnits(variant),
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
        available: soldOut ? 0 : availableUnits({ stock: 1, maxQuantity }),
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
      className="group relative flex h-full flex-col bg-transparent"
    >
      {/* CARD CONTAINER */}
      <div
        className="relative overflow-hidden rounded-2xl bg-[#17171a]"
      >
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
                  sizes={sizes}
                  loading={priority ? "eager" : "lazy"}
                  fetchPriority={priority && imgIndex === 0 ? "high" : "auto"}
                  decoding={priority ? "sync" : "async"}
                  draggable={false}
                  className="object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.03] group-active:scale-[1.015]"
                />
              </div>
              <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/35 via-transparent via-30% to-transparent" />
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
                  sizes={sizes}
                  loading={priority ? "eager" : "lazy"}
                  fetchPriority={priority && imgIndex === 0 ? "high" : "auto"}
                  decoding={priority ? "sync" : "async"}
                  draggable={false}
                  className="object-cover object-center transition-transform duration-700 ease-out group-hover:scale-[1.03] group-active:scale-[1.015]"
                />
              </div>
              <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/35 via-transparent via-30% to-transparent" />
            </div>
          </Link>
        )}

        {/* PEÇA INDISPONÍVEL */}
        {soldOut && (
          <div className="absolute bottom-2 left-2 right-2 z-30 pointer-events-none flex">
            <span className="inline-flex items-center rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-medium text-white/80">
              Indisponível
            </span>
          </div>
        )}

        {/* SETAS DE NAVEGAÇÃO DE IMAGENS */}
        {imgs.length > 1 && (
          <>
            <button
              onClick={prevImage}
              aria-label="Imagem anterior"
              className="absolute left-0 top-1/2 -translate-y-1/2 z-20 flex h-11 w-11 items-center justify-center text-white transition-opacity [&>svg]:box-content [&>svg]:rounded-full [&>svg]:bg-black/45 [&>svg]:p-1.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:!opacity-100 hover:text-[var(--gold)]"
            >
              <ChevronLeft size={16} />
            </button>

            <button
              onClick={nextImage}
              aria-label="Próxima imagem"
              className="absolute right-0 top-1/2 -translate-y-1/2 z-20 flex h-11 w-11 items-center justify-center text-white transition-opacity [&>svg]:box-content [&>svg]:rounded-full [&>svg]:bg-black/45 [&>svg]:p-1.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 focus-visible:!opacity-100 hover:text-[var(--gold)]"
            >
              <ChevronRight size={16} />
            </button>
          </>
        )}

        {/* 🔥 BADGES REDESENHADAS: Empilhamento vertical ultracompacto que NÃO cobre o rosto das modelos */}
        {(badge || discount) && (
          <div className="absolute top-2.5 left-2.5 flex flex-col items-start gap-1 z-20 pointer-events-none">
            {discount && (
              <span className="px-2 py-0.5 text-[11px] uppercase !tracking-[0.08em] bg-[var(--gold)] text-black rounded-full font-bold whitespace-nowrap">
                {discount}% OFF
              </span>
            )}
            {badge && (
              <span className="px-2 py-0.5 text-[11px] uppercase !tracking-[0.08em] bg-black/60 text-white/90 border border-white/20 rounded-full font-medium backdrop-blur-md whitespace-nowrap">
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
      <div className="mt-3 px-0.5 flex flex-col flex-grow bg-transparent">
        <Link href={productUrl} className="flex-grow py-1">
          <h3 className="font-sans text-[13px] md:text-sm leading-snug text-white/90 line-clamp-2 group-hover:text-[var(--gold)] transition-colors">
            {name}
          </h3>
        </Link>

        <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
          <p className="text-base font-semibold text-[var(--gold)]">
            {range.varies && (
              <span className="mr-1 text-[11px] font-normal text-white/60">a partir de</span>
            )}
            {brl(range.min)}
          </p>

          {oldPrice && oldPrice > range.min && (
            <p className="text-xs text-white/60 line-through">
              {brl(oldPrice)}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={handleAddToCart}
          disabled={soldOut || adding}
          aria-label={`${soldOut ? "Indisponível:" : hasVariants ? "Ver opções de" : "Comprar"} ${name}`}
          className="mt-2.5 flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-white/20 px-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-white transition-[color,background-color,border-color,transform] duration-200 hover:border-[var(--gold)] hover:bg-[var(--gold)] hover:text-black active:scale-[0.98] active:border-[var(--gold)] disabled:cursor-not-allowed disabled:border-white/15 disabled:text-white/60 disabled:hover:bg-transparent"
        >
          <ShoppingBag size={14} />
          {soldOut ? "Indisponível" : adding ? "Adicionando..." : hasVariants ? "Ver opções" : "Comprar"}
        </button>
      </div>
    </div>
  );
}
