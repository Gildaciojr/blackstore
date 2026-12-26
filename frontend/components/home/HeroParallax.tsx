"use client";

import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useMemo, useState } from "react";
import { STORE_IMAGES } from "@/lib/storeImages";

type SlideType = "collection" | "product" | "promo";

type Slide = {
  type: SlideType;
  image: string;
  focus: string;
  focusDesktop: string;
  title1: string;
  title2: string;
  subtitle: string;
  cta1: string;
  cta2: string;
  /** Foto deitada. Sem valor quando o servidor não conseguiu ler o formato. */
  wide?: boolean;
};

const fallbackSlides: Slide[] = [
  {
    type: "collection",
    image: STORE_IMAGES.hero,
    focus: "center 20%",
    focusDesktop: "center 10%", // 🔥 Ancorado no topo para nunca cortar a cabeça da modelo no notebook
    title1: "Moda que",
    title2: "impõe presença",
    subtitle:
      "Performance, estética e atitude. A nova coleção redefine o conceito premium.",
    cta1: "#lancamentos",
    cta2: "/catalog",
  },
  {
    type: "product",
    image: STORE_IMAGES.product3,
    focus: "center 20%",
    focusDesktop: "center 10%", // 🔥 Ancorado no topo para nunca cortar a cabeça da modelo no notebook
    title1: "Elegância em",
    title2: "movimento",
    subtitle: "Peças criadas para performance e sofisticação em cada detalhe.",
    cta1: "/catalog",
    cta2: "/catalog",
  },
];

const SLIDE_MS = 5200;

const HIGHLIGHTS = [
  ["Compra segura", "dados protegidos"],
  ["Parcele em até 3x", "sem juros"],
  ["Qualidade premium", "alta durabilidade"],
] as const;

type HeroParallaxProps = {
  slides?: Slide[];
};

export default function HeroParallax({
  slides: externalSlides,
}: HeroParallaxProps) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  // A primeira abertura chega pronta do servidor; só as trocas seguintes animam.
  const [rotated, setRotated] = useState(false);
  // Fotos em pé ocupam a metade direita em telas largas, para aparecer a peça inteira;
  // banners deitados continuam ocupando a largura toda.
  const [wideImages, setWideImages] = useState<Record<string, boolean>>({});

  const slidesState = useMemo(() => {
    if (externalSlides && externalSlides.length > 0) {
      return externalSlides;
    }
    return fallbackSlides;
  }, [externalSlides]);

  const safeIndex =
    slidesState.length > 0
      ? ((index % slidesState.length) + slidesState.length) % slidesState.length
      : 0;

  const slide = slidesState[safeIndex];

  const count = slidesState.length;

  function goTo(next: number) {
    setRotated(true);
    setIndex(next);
  }

  // Um temporizador por slide, sem atualizar a tela a cada quadro.
  useEffect(() => {
    if (paused || count < 2) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = setTimeout(() => {
      setRotated(true);
      setIndex((value) => (value + 1) % count);
    }, SLIDE_MS);
    return () => clearTimeout(timer);
  }, [index, paused, count]);

  if (!slide) return null;

  const wide = slide.wide ?? wideImages[slide.image] === true;

  return (
    <>
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative w-full h-[74svh] min-h-[30rem] md:h-[84vh] md:min-h-[34rem] overflow-hidden bg-black [@media(max-height:500px)]:!h-[100svh] [@media(max-height:500px)]:!min-h-[22rem]"
    >
      {/* BACKGROUND DA HERO */}
      {/* A primeira imagem aparece sem esmaecer: é o maior conteúdo da tela. */}
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={slide.image}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1 }}
          className={`absolute inset-y-0 right-0 left-0 overflow-hidden bg-black ${wide ? "" : "md:left-[44%]"}`}
        >
          <Image
            src={slide.image}
            alt="Blackstore"
            fill
            priority
            fetchPriority="high"
            sizes={wide ? "100vw" : "(max-width: 767px) 100vw, 56vw"}
            onLoad={(event) => {
              const { naturalWidth, naturalHeight } = event.currentTarget;
              if (slide.wide === undefined && naturalWidth > naturalHeight) {
                setWideImages((known) => ({ ...known, [slide.image]: true }));
              }
            }}
            className="w-full h-full object-cover [object-position:var(--focus)] md:[object-position:center_15%]"
            style={{ "--focus": slide.focus } as React.CSSProperties}
          />
        </motion.div>
      </AnimatePresence>

      {/* OVERLAY DE LEITURA (GRADIENTE LUXO) */}
      <div
        className={`absolute inset-0 pointer-events-none bg-gradient-to-t from-black/95 via-black/55 via-40% to-transparent to-70% ${
          wide
            ? "md:bg-gradient-to-r md:from-black/85 md:via-black/45 md:via-50% md:to-transparent md:to-100%"
            : "md:bg-gradient-to-r md:from-[#0b0b0d] md:from-44% md:via-[#0b0b0d]/40 md:via-52% md:to-transparent md:to-65%"
        }`}
      />

      {/* CONTEÚDO DA HERO */}
      <div className="relative z-10 flex h-full items-end pb-16 md:items-center md:pb-24 md:pt-10 [@media(max-height:500px)]:!items-end [@media(max-height:500px)]:!pb-14">
        <div className="w-full max-w-7xl mx-auto px-5 md:px-10">
          <motion.div
            key={index}
            initial={rotated ? "hidden" : false}
            animate="show"
            variants={{
              hidden: {},
              show: {
                transition: {
                  staggerChildren: 0.12,
                  delayChildren: 0.2,
                },
              },
            }}
            className="w-full max-w-full sm:max-w-md md:max-w-[40%] lg:max-w-lg"
          >
            {/* LABEL */}
            <motion.p
              variants={{
                hidden: { opacity: 0, y: 20 },
                show: { opacity: 1, y: 0 },
              }}
              transition={{ duration: 0.6 }}
              className="uppercase text-[11px] tracking-[0.18em] text-[var(--gold)] drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
            >
              {slide.type === "promo"
                ? "Oferta especial"
                : slide.type === "product"
                  ? "Alta performance"
                  : "Nova coleção"}
            </motion.p>

            {/* TITLE */}
            <motion.h1
              variants={{
                hidden: { opacity: 0, y: 40 },
                show: { opacity: 1, y: 0 },
              }}
              transition={{ duration: 0.8 }}
              className="mt-2 text-4xl sm:text-5xl lg:text-6xl xl:text-7xl leading-tight text-balance [@media(max-height:500px)]:!text-3xl"
            >
              <span className="text-white line-clamp-3 break-words [text-shadow:0_2px_16px_rgba(0,0,0,0.6)]">
                {slide.title1}
              </span>
              <span className="block text-[var(--gold)] [text-shadow:0_2px_16px_rgba(0,0,0,0.6)]">
                {slide.title2}
              </span>
            </motion.h1>

            {/* SUBTITLE */}
            <motion.p
              variants={{
                hidden: { opacity: 0, y: 30 },
                show: { opacity: 1, y: 0 },
              }}
              transition={{ duration: 0.7 }}
              className="[@media(max-height:600px)]:hidden mt-3 max-w-md overflow-hidden line-clamp-2 md:line-clamp-4 text-[13px] md:text-base leading-relaxed text-white/80 md:text-white/70"
            >
              {slide.subtitle}
            </motion.p>

            {/* BUTTONS */}
            <motion.div
              variants={{
                hidden: { opacity: 0, y: 30 },
                show: { opacity: 1, y: 0 },
              }}
              transition={{ duration: 0.7 }}
              className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 md:mt-7"
            >
              <Link
                href={slide.cta1}
                className="bs-btn bs-btn-primary"
              >
                {slide.type === "promo" ? "Aproveitar agora" : "Quero essa coleção"}
              </Link>
              <Link
                href={slide.cta2}
                className="inline-flex min-h-11 items-center text-xs uppercase tracking-[0.18em] text-white underline decoration-[var(--gold)] underline-offset-8 hover:text-[var(--gold)]"
              >
                Explorar catálogo
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </div>

      {/* BENEFÍCIOS BAR: sobre a foto só em telas largas; no celular vem logo abaixo. */}
      <div className="absolute bottom-14 hidden w-full z-20 md:block [@media(max-height:500px)]:!hidden">
        <div className="max-w-7xl mx-auto px-10">
          <div className="grid max-w-[40%] grid-cols-3 gap-4 border-t border-white/15 pt-4 lg:max-w-lg">
            {HIGHLIGHTS.map(([title, detail]) => (
              <div key={title} className="flex flex-col leading-tight">
                <p className="text-[13px] font-medium text-white">{title}</p>
                <p className="text-xs text-white/65">{detail}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* BARRA DE PROGRESSO DO SLIDE */}
      {count > 1 && (
        <div className="absolute bottom-10 left-0 w-full px-5 md:bottom-8 md:px-10">
          <div className="h-[2px] bg-white/10 w-full rounded-full overflow-hidden">
            <div
              key={index}
              className="bs-slide-progress h-full bg-[var(--gold)]"
              style={{
                animationDuration: `${SLIDE_MS}ms`,
                animationPlayState: paused ? "paused" : "running",
              }}
            />
          </div>
        </div>
      )}

      {/* INDICADORES (DOTS) */}
      <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 flex gap-3">
        {slidesState.map((_, i) => (
          <button key={i} onClick={() => goTo(i)} aria-label={`Slide ${i + 1}`} className="flex h-11 min-w-8 items-center justify-center">
            <span
              className={`block h-[2px] transition-all duration-300 ${
                i === index ? "bg-[var(--gold)] w-10" : "bg-white/30 w-6"
              }`}
            />
          </button>
        ))}
      </div>
    </section>

    <ul className="grid grid-cols-3 gap-2 border-b border-white/10 px-3 py-3 text-center md:hidden">
      {HIGHLIGHTS.map(([title, detail]) => (
        <li key={title} className="leading-tight">
          <p className="text-[11px] font-medium text-white">{title}</p>
          <p className="text-[11px] text-white/65">{detail}</p>
        </li>
      ))}
    </ul>
    </>
  );
}