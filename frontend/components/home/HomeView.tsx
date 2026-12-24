"use client";

import HeroParallax from "@/components/home/HeroParallax";
import ProductCard from "@/components/ui/ProductCard";
import Reveal from "@/components/ui/Reveal";
import Image from "next/image";
import Link from "next/link";
import Lookbook from "@/components/sections/Lookbook";
import InstagramShowcase from "@/components/sections/InstagramShowcase";
import { apiFetch } from "@/lib/api";
import HomeRecent from "@/components/home/HomeRecent";
import { useFreshOnReuse } from "@/hooks/useFreshOnReuse";
import CategoryNav from "@/components/home/CategoryNav";
import {
  parseHome,
  type Category,
  type HomeResponse,
  type HomeSectionItem,
  type LookbookItem,
} from "@/lib/homeData";
import type { Product, Variant } from "@/lib/parseProduct";
import ProductQuickView from "@/components/ui/ProductQuickView";
import WeeklyBestSellers from "@/components/sections/WeeklyBestSellers";
import CouponFloatingBanner from "@/components/ui/CouponFloatingBanner";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { ChevronLeft, ChevronRight, ArrowRight, Sparkles } from "lucide-react";
import { STORE_WHATSAPP_URL } from "@/lib/whatsapp";
import WholesaleBanner from "@/components/commerce/WholesaleBanner";

type QuickProduct = {
  id: string;
  name: string;
  price: number;
  image: string;
  images: string[];
  oldPrice?: number;
  variants?: Variant[];
  description?: string;
  stock?: number;
  maxQuantity?: number | null;
};

type HeroParallaxSlides = ComponentProps<typeof HeroParallax>["slides"];
type HeroSlide = NonNullable<HeroParallaxSlides>[number];

const LookbookTyped = Lookbook as unknown as React.ComponentType<{
  items: LookbookItem[];
}>;

export default function HomeView({
  initialHome,
  categories,
  covers,
  renderedAt,
  heroShapes,
}: {
  initialHome: HomeResponse | null;
  categories: Category[];
  /** Fotos da abertura mais largas que altas, por caminho cadastrado. */
  heroShapes: Record<string, boolean>;
  covers: Record<string, string>;
  renderedAt: number;
}) {
  const [home, setHome] = useState<HomeResponse | null>(initialHome);
  const [quickProduct, setQuickProduct] = useState<QuickProduct | null>(null);
  const [loading, setLoading] = useState(initialHome === null);
  // Página vinda do cache de navegação: busca preços e estoque de novo.
  const reused = useFreshOnReuse(renderedAt);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialHome !== null && !reused) return;

    async function loadHome() {
      try {
        const data = parseHome(await apiFetch<unknown>("/home"));
        if (data) setHome(data);
      } catch (err) {
        console.error("Erro ao carregar dados da home", err);
      } finally {
        setLoading(false);
      }
    }

    void loadHome();
  }, [initialHome, reused]);

  const scroll = useCallback((direction: "left" | "right") => {
    if (!scrollRef.current) return;

    const firstChild = scrollRef.current.firstElementChild as HTMLElement | null;
    if (!firstChild) return;

    const cardWidth = firstChild.offsetWidth + 24;

    scrollRef.current.scrollBy({
      left: direction === "left" ? -cardWidth : cardWidth,
      behavior: "smooth",
    });
  }, []);

  const resolveImage = useCallback((url: string) => {
    if (!url) return "";
    if (url.startsWith("http")) return url;
    if (url.startsWith("/images")) return url;

    const normalizedPath = url.startsWith("/") ? url : `/${url}`;
    return `${process.env.NEXT_PUBLIC_API_URL}${normalizedPath}`;
  }, []);

  const getCover = useCallback(
    (product: Product) => resolveImage(product.image),
    [resolveImage]
  );

  const getImages = useCallback(
    (product: Product) => product.medias?.map((m) => resolveImage(m.url)) ?? [],
    [resolveImage]
  );

  const normalizeProduct = useCallback(
    (product: Product): QuickProduct => ({
      id: product.id,
      name: product.name,
      price: product.price,
      image: getCover(product),
      images: getImages(product),
      oldPrice: product.oldPrice ?? undefined,
      variants: product.variants ?? [],
      stock: product.stock,
      maxQuantity: product.maxQuantity,
      description: product.description ?? "",
    }),
    [getCover, getImages]
  );

  const heroSlides = useMemo<HeroSlide[]>(() => {
    if (!home?.hero || home.hero.length === 0) return [];

    return home.hero.map<HeroSlide>((item) => {
      const normalizedType: HeroSlide["type"] =
        item.hero.type === "PROMO"
          ? "promo"
          : item.hero.type === "PRODUCT"
            ? "product"
            : "collection";

      return {
        type: normalizedType,
        image: resolveImage(item.hero.image ?? item.product.image),
        wide: heroShapes[item.hero.image ?? item.product.image],
        focus: item.hero.focus ?? "center 25%",
        focusDesktop: item.hero.focusDesktop ?? "center 22%",
        title1: item.hero.title1 ?? item.product.name,
        title2: item.hero.title2 ?? "Blackstore",
        subtitle:
          item.hero.subtitle ??
          item.product.description ??
          "Peças premium selecionadas para destacar sua presença.",
        cta1: item.hero.cta1 ?? "#lancamentos",
        cta2: item.hero.cta2 ?? `/product/${item.product.slug}`,
      };
    });
  }, [home, resolveImage, heroShapes]);

  const launchProducts = useMemo(() => home?.launches?.map((item) => item.product) ?? [], [home]);
  const promotionItems = useMemo(() => home?.promotions ?? [], [home]);
  const featuredPromotion = useMemo(() => promotionItems[0]?.product ?? null, [promotionItems]);

  const featuredPromotionBanner = useMemo(() => {
    if (!promotionItems.length) return null;
    const firstPromotion = promotionItems[0].product;
    const promotionImages = getImages(firstPromotion);

    if (promotionImages.length > 0) return promotionImages[0];
    return getCover(firstPromotion);
  }, [promotionItems, getCover, getImages]);

  function generateFallbackLookbook(products: HomeSectionItem[]): LookbookItem[] {
    if (!products || products.length === 0) return [];

    const safeProducts = products.slice(0, 6);
    const result: LookbookItem[] = [];

    safeProducts.forEach((p, i) => {
      const isTop = i % 2 === 0;
      result.push({
        id: `${isTop ? "top" : "bottom"}-${p.product.id}`,
        position: i + 1,
        type: isTop ? "TOP" : "BOTTOM",
        active: true,
        product: p.product,
        top: isTop ? "30%" : "65%",
        left: isTop ? "60%" : "50%",
      });
    });

    return result;
  }

  const lookbookItems = useMemo(() => {
    if (home?.lookbook && home.lookbook.length > 0) return home.lookbook;

    const fallback = generateFallbackLookbook([
      ...(home?.launches ?? []),
      ...(home?.promotions ?? []),
    ]);

    return fallback.length > 0 ? fallback : [];
  }, [home]);

  if (loading) {
    return (
      <section className="min-h-screen bg-[#0b0b0d] flex flex-col items-center justify-center">
        <div className="w-8 h-8 border-2 border-[var(--gold)] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-white/60 text-xs tracking-[0.18em] uppercase">Carregando Blackstore...</p>
      </section>
    );
  }

  return (
    <>
      {/* 🔥 BANNER FLUTUANTE DE CUPOM PROMOCIONAL */}
      <CouponFloatingBanner />

      <HeroParallax slides={heroSlides.length > 0 ? heroSlides : undefined} />

      <WholesaleBanner />

      <CategoryNav
        categories={categories}
        covers={covers}
        products={[...(home?.launches ?? []), ...(home?.bestSellers ?? []), ...(home?.promotions ?? [])].map(
          (item) => item.product,
        )}
      />

      {/* LANÇAMENTOS */}
      <section id="lancamentos" className="relative overflow-hidden py-10 md:py-16">
        <div className="max-w-[1500px] mx-auto px-4 sm:px-6 md:px-8 lg:px-10">
          <Reveal>
            <div className="mb-6 flex items-end justify-between gap-4 md:mb-10">
              <div>
                <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold)]">
                  <Sparkles size={12} /> Novidades
                </p>
                <h2 className="bs-heading">Lançamentos</h2>
              </div>

              <div className="flex items-center justify-end gap-4">
                <Link
                  href="/catalog"
                  className="group inline-flex min-h-11 items-center gap-2 text-xs uppercase tracking-[0.18em] text-white/75 hover:text-[var(--gold)] transition-colors"
                >
                  Ver tudo<span className="sr-only"> no catálogo</span>
                  <ArrowRight size={14} className="transform group-hover:translate-x-1 transition-transform" />
                </Link>

                <div className="hidden md:flex items-center gap-2 pl-4 border-l border-white/10">
                  <button
                    onClick={() => scroll("left")}
                    aria-label="Rolar para a esquerda"
                    className="w-11 h-11 rounded-full border border-white/15 bg-white/5 backdrop-blur-xl flex items-center justify-center text-white hover:border-[var(--gold)] hover:text-[var(--gold)] hover:bg-white/10 transition-all active:scale-95 shadow-lg"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    onClick={() => scroll("right")}
                    aria-label="Rolar para a direita"
                    className="w-11 h-11 rounded-full border border-white/15 bg-white/5 backdrop-blur-xl flex items-center justify-center text-white hover:border-[var(--gold)] hover:text-[var(--gold)] hover:bg-white/10 transition-all active:scale-95 shadow-lg"
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              </div>
            </div>

            <div className="relative -mx-4 sm:-mx-6 md:-mx-8 lg:-mx-10 px-4 sm:px-6 md:px-8 lg:px-10">
              <div
                ref={scrollRef}
                className="
                  scrollbar-hide
                  flex gap-3 sm:gap-5 md:gap-6
                  overflow-x-auto
                  overflow-y-hidden
                  scroll-smooth
                  snap-x snap-mandatory
                  py-2
                "
                style={{ WebkitOverflowScrolling: "touch" }}
              >
                {launchProducts.map((product, index) => (
                  <div
                    key={product.id}
                    className="
                      w-[64%] 
                      sm:w-[calc(50%-12px)] 
                      md:w-[calc(33.333%-16px)] 
                      lg:w-[calc(25%-18px)] 
                      xl:w-[calc(20%-20px)]
                      shrink-0 
                      snap-start snap-always
                    "
                  >
                    <Reveal delay={0.05 * (index + 1)}>
                      <ProductCard
                        id={product.id}
                        slug={product.slug}
                        image={getCover(product)}
                        images={getImages(product)}
                        name={product.name}
                        price={product.price}
                        oldPrice={product.oldPrice ?? undefined}
                        stock={product.stock}
                        maxQuantity={product.maxQuantity}
                        variants={product.variants}
                        badge="NOVO"
                        onQuickView={() => setQuickProduct(normalizeProduct(product))}
                      />
                    </Reveal>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* MAIS VENDIDOS */}
      <section className="relative py-10 md:py-16">
        <Reveal>
          <div className="max-w-[1500px] mx-auto px-4 sm:px-6 md:px-8 lg:px-10">
            <div className="mb-6 md:mb-10">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold)]">Destaques</p>
              <h2 className="bs-heading">Mais vendidos da semana</h2>
            </div>

            <WeeklyBestSellers
              items={home?.bestSellers ?? []}
              getCover={getCover}
              getImages={getImages}
              onQuickView={(product: Product) => setQuickProduct(normalizeProduct(product))}
            />
          </div>
        </Reveal>
      </section>

      <Reveal>
        <LookbookTyped items={lookbookItems} />
      </Reveal>

      {/* SEÇÃO CONECTE-SE */}
      <section className="relative border-y border-white/10 py-12 md:py-16">
        <Reveal>
          <div className="mx-auto max-w-2xl px-6 text-center">
            <p className="text-[11px] uppercase tracking-[0.18em] text-[var(--gold)]">Conecte-se</p>
            <h2 className="bs-heading mt-2 text-balance">
              Muito além <span className="text-[var(--gold)]">de uma loja online</span>
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-white/70 md:text-base">
              Mais do que vestir, é sobre presença, atitude e identidade.
            </p>

            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <a
                href={STORE_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="bs-btn bs-btn-primary"
              >
                Atendimento via WhatsApp
              </a>
              <a
                href="https://instagram.com/blackstoreloja1"
                target="_blank"
                rel="noopener noreferrer"
                className="bs-btn bs-btn-secondary"
              >
                Instagram Blackstore
              </a>
            </div>
          </div>
        </Reveal>
      </section>

      <Reveal>
        <InstagramShowcase />
      </Reveal>

      {/* PROMOÇÃO DA SEMANA */}
      <section id="promocao" className="relative overflow-hidden py-10 md:py-16">
        <div className="relative z-10 mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 md:px-8 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--gold)]">Oferta especial</p>
            <h2 className="bs-heading mt-1">Promoção da semana</h2>

            {featuredPromotion && (
              <div className="mx-auto mt-6 max-w-xs sm:max-w-sm lg:mx-0">
                <ProductCard
                  id={featuredPromotion.id}
                  slug={featuredPromotion.slug}
                  image={getCover(featuredPromotion)}
                  images={getImages(featuredPromotion)}
                  name={featuredPromotion.name}
                  price={featuredPromotion.price}
                  oldPrice={featuredPromotion.oldPrice ?? undefined}
                  stock={featuredPromotion.stock}
                  maxQuantity={featuredPromotion.maxQuantity}
                  variants={featuredPromotion.variants}
                  highlight
                  badge="OFERTA"
                  onQuickView={() => setQuickProduct(normalizeProduct(featuredPromotion))}
                />
              </div>
            )}
          </div>

          {/* No celular o cartão já mostra a foto; o quadro ampliado fica para telas largas. */}
          <div className="relative hidden lg:block lg:h-[600px] overflow-hidden rounded-2xl border border-white/5">
            <Image
              src={featuredPromotionBanner || "/images/product-3.jpg"}
              alt="Promoção"
              fill
              sizes="(max-width: 1024px) 100vw, 50vw"
              className="object-cover"
            />
          </div>
        </div>
      </section>

      <HomeRecent />

      {quickProduct && (
        <ProductQuickView
          product={quickProduct}
          onClose={() => setQuickProduct(null)}
        />
      )}
    </>
  );
}