"use client";

import Image from "next/image";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useMemo, useState } from "react";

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
};

const fallbackSlides: Slide[] = [
  {
    type: "collection",
    image: "/images/hero.jpg",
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
    image: "/images/product-3.jpg",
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

  return (
    <>
    <section
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="relative w-full h-[76svh] min-h-[30rem] md:h-[88vh] md:min-h-[34rem] overflow-hidden bg-black"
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
          className="absolute inset-0 w-full h-full overflow-hidden bg-black"
        >
          <Image
            src={slide.image}
            alt="Blackstore"
            fill
            priority
            fetchPriority="high"
            sizes="100vw"
            className="w-full h-full object-cover [object-position:var(--focus)] md:[object-position:center_10%]"
            style={{ "--focus": slide.focus } as React.CSSProperties}
          />
        </motion.div>
      </AnimatePresence>

      {/* OVERLAY DE LEITURA (GRADIENTE LUXO) */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/30 md:bg-gradient-to-r md:from-black/85 md:via-black/50 md:to-transparent pointer-events-none" />

      {/* CONTEÚDO DA HERO */}
      <div className="relative z-10 flex items-center h-full pt-10">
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
            className="w-full max-w-full sm:max-w-sm md:max-w-lg lg:max-w-xl"
          >
            {/* LABEL */}
            <motion.p
              variants={{
                hidden: { opacity: 0, y: 20 },
                show: { opacity: 1, y: 0 },
              }}
              transition={{ duration: 0.6 }}
              className="uppercase text-[11px] tracking-[0.4em] text-white/70 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
            >
              {slide.type === "promo"
                ? "Últimas unidades"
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
              className="mt-3 text-3xl sm:text-4xl md:text-6xl lg:text-7xl font-light leading-tight"
            >
              <span className="block text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.9)]">
                {slide.title1}
              </span>
              <span className="block bg-gradient-to-r from-[var(--gold)] via-[#f5d07a] to-white bg-clip-text text-transparent drop-shadow-[0_6px_25px_rgba(212,175,55,0.35)]">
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
              className="mt-4 max-w-lg overflow-hidden line-clamp-5 md:line-clamp-4 text-xs sm:text-sm md:text-base leading-relaxed text-white/75 md:text-white/60 drop-shadow-[0_2px_10px_rgba(0,0,0,0.58)] md:drop-shadow-[0_2px_8px_rgba(0,0,0,0.42)]"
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
              className="mt-6 flex flex-col sm:flex-row gap-3.5"
            >
              <Link
                href={slide.cta1}
                className="px-6 py-3.5 rounded-full bg-[var(--gold)] text-black text-[11px] tracking-[0.3em] uppercase font-semibold text-center hover:scale-[1.02] active:scale-95 transition shadow-xl"
              >
                {slide.type === "promo" ? "Aproveitar agora" : "Quero essa coleção"}
              </Link>
              <Link
                href={slide.cta2}
                className="px-6 py-3.5 rounded-full border border-white/20 text-[11px] tracking-[0.3em] uppercase text-center hover:bg-white/10 hover:border-white/50 transition"
              >
                Explorar catálogo
              </Link>
            </motion.div>
          </motion.div>
        </div>
      </div>

      {/* BENEFÍCIOS BAR: sobre a foto só em telas largas; no celular vem logo abaixo. */}
      <div className="absolute bottom-16 hidden w-full z-20 md:block">
        <div className="max-w-7xl mx-auto px-10">
          <div className="bg-black/50 backdrop-blur-md border border-white/10 rounded-2xl grid grid-cols-3 gap-2 px-5 py-4">
            {HIGHLIGHTS.map(([title, detail]) => (
              <div key={title} className="flex flex-col leading-tight">
                <p className="text-sm font-medium text-white">{title}</p>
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