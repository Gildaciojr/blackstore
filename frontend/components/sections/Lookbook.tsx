"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { brl } from "@/lib/format";
import type { Look } from "@/lib/looks";

const SLIDE_MS = 6000;
/** Duração do esmaecer ao voltar do último look para o primeiro. */
const FADE_MS = 260;
/** Sem rolagem por este tempo, a faixa parou. */
const SETTLE_MS = 140;

function resolveImage(url: string) {
  if (url.startsWith("http") || url.startsWith("/images")) return url;
  return `${process.env.NEXT_PUBLIC_API_URL}${url.startsWith("/") ? url : `/${url}`}`;
}

const priceText = (look: Look) => `${look.varies ? "A partir de " : ""}${brl(look.price)}`;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Vitrine editorial. A faixa usa a rolagem nativa com encaixe, então o gesto no celular
 * é o do próprio sistema; as setas e o avanço automático só rolam essa mesma faixa.
 */
export default function Lookbook({ looks }: { looks: Look[] }) {
  const track = useRef<HTMLDivElement>(null);
  const section = useRef<HTMLElement>(null);
  const resume = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Look pedido por último: cliques rápidos somam a partir dele, não do que ainda rola. */
  const target = useRef(0);
  /** A rolagem em curso veio de move(), e não do dedo, da roda ou do foco. */
  const guided = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fade = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [holding, setHolding] = useState(false);
  const [focused, setFocused] = useState(false);
  const [fading, setFading] = useState(false);
  /** Recomeça a contagem do look depois de cada interação. */
  const [cycle, setCycle] = useState(0);
  const [failed, setFailed] = useState<string[]>([]);
  /** Fotos já pedidas: a atual e a seguinte; as demais esperam a vez. */
  const [reach, setReach] = useState(1);

  const count = looks.length;
  const active = Math.min(index, count - 1);
  const playing = count > 1 && visible && !paused && !holding && !focused;

  const slideAt = (position: number) =>
    track.current?.children[position] as HTMLElement | undefined;

  const scrollToLook = useCallback((position: number, behavior: ScrollBehavior) => {
    const left = (slideAt(position)?.offsetLeft ?? 0) - (slideAt(0)?.offsetLeft ?? 0);
    track.current?.scrollTo({ left, behavior });
  }, []);

  const move = useCallback(
    (step: 1 | -1) => {
      if (count < 2) return;
      const next = target.current + step;
      const position = (next + count) % count;
      target.current = position;
      guided.current = true;
      if (settle.current) clearTimeout(settle.current);
      setReach((known) => Math.max(known, Math.min(position + 1, count - 1)));

      if (reducedMotion()) {
        scrollToLook(position, "instant");
        return;
      }
      // Já esmaecendo: ao reaparecer, a faixa vai para o último look pedido.
      if (fade.current) return;
      if (next === position) {
        scrollToLook(position, "smooth");
        return;
      }
      // Dar a volta rolando tudo de novo cansaria: a faixa esmaece e recomeça.
      // Antes, para a rolagem em curso, que senão deslocaria o encaixe do recomeço.
      track.current?.scrollTo({ left: track.current.scrollLeft, behavior: "instant" });
      setFading(true);
      fade.current = setTimeout(() => {
        fade.current = null;
        scrollToLook(target.current, "instant");
        setFading(false);
      }, FADE_MS);
    },
    [count, scrollToLook],
  );

  // O look em destaque é sempre o que está encaixado, venha do dedo, da seta ou do tempo.
  useEffect(() => {
    const element = track.current;
    if (!element) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const step = (slideAt(1)?.offsetLeft ?? 0) - (slideAt(0)?.offsetLeft ?? 0);
      if (step <= 0) return;
      const position = Math.max(0, Math.min(count - 1, Math.round(element.scrollLeft / step)));
      setIndex(position);
      setReach((known) => Math.max(known, Math.min(position + 1, count - 1)));
    };
    const onScroll = () => {
      frame ||= requestAnimationFrame(read);
      if (settle.current) clearTimeout(settle.current);
      settle.current = setTimeout(() => {
        const step = (slideAt(1)?.offsetLeft ?? 0) - (slideAt(0)?.offsetLeft ?? 0);
        if (step <= 0 || fade.current) return;
        if (guided.current) {
          // Cliques muito seguidos podem parar a rolagem fora do encaixe: termina o caminho.
          guided.current = false;
          if (Math.abs(element.scrollLeft - target.current * step) > 1) {
            scrollToLook(target.current, "smooth");
          }
          return;
        }
        // Parou onde o dedo deixou: as setas continuam daí.
        target.current = Math.max(0, Math.min(count - 1, Math.round(element.scrollLeft / step)));
      }, SETTLE_MS);
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    const byHand = () => {
      guided.current = false;
    };
    const manual = ["pointerdown", "touchstart", "wheel", "focusin"] as const;
    manual.forEach((name) => element.addEventListener(name, byHand, { passive: true }));

    // Mudou a largura (janela, rotação), mudou o tamanho das fotos: mantém o mesmo look.
    let width = element.clientWidth;
    const resize = new ResizeObserver(() => {
      if (element.clientWidth === width) return;
      width = element.clientWidth;
      scrollToLook(target.current, "instant");
    });
    resize.observe(element);
    return () => {
      element.removeEventListener("scroll", onScroll);
      manual.forEach((name) => element.removeEventListener(name, byHand));
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [count, scrollToLook]);

  // Fora da tela ou com a aba oculta, nada avança.
  useEffect(() => {
    const element = section.current;
    if (!element) return;
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(
      ([entry]) => {
        inView = entry.isIntersecting;
        update();
      },
      { threshold: 0.4 },
    );
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [count]);

  useEffect(
    () => () => {
      for (const timer of [resume, settle, fade]) {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
      }
    },
    [],
  );

  if (count === 0) return null;

  function hold() {
    if (resume.current) clearTimeout(resume.current);
    setHolding(true);
  }

  /** Solta depois de um respiro, com a contagem do zero. */
  function release(delay: number) {
    if (resume.current) clearTimeout(resume.current);
    resume.current = setTimeout(() => {
      setHolding(false);
      setCycle((value) => value + 1);
    }, delay);
  }

  function handleKey(event: KeyboardEvent) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowRight" ? 1 : -1);
  }

  const look = looks[active];
  const arrow =
    "flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white transition-colors hover:border-[var(--gold)] hover:text-[var(--gold)]";

  return (
    <section
      ref={section}
      id="looks"
      aria-roledescription="carrossel"
      aria-labelledby="looks-titulo"
      onKeyDown={handleKey}
      onPointerEnter={(event: PointerEvent) => event.pointerType === "mouse" && hold()}
      onPointerLeave={(event: PointerEvent) => event.pointerType === "mouse" && release(0)}
      onTouchStart={hold}
      onTouchEnd={() => release(1500)}
      onTouchCancel={() => release(1500)}
      onFocus={(event: FocusEvent) => setFocused(event.target.matches(":focus-visible"))}
      onBlur={() => setFocused(false)}
      className="relative overflow-hidden py-10 md:py-16"
    >
      <div className="mx-auto flex max-w-[1500px] flex-col md:grid md:grid-cols-[minmax(15rem,5fr)_minmax(0,8fr)] md:items-center md:gap-10 md:pl-8 lg:gap-16 lg:pl-10 2xl:pl-0">
        <div className="contents md:flex md:flex-col">
          <header className="mb-5 px-4 sm:px-6 md:mb-10 md:px-0">
            <p className="text-[11px] font-semibold uppercase text-[var(--gold)]">Inspire-se</p>
            <h2 id="looks-titulo" className="bs-heading mt-1 lg:!text-6xl">
              Looks Blackstore
            </h2>
          </header>

          {/* Mesmo bloco no celular (abaixo da foto) e em telas largas (ao lado). */}
          <div className="order-2 px-4 pt-5 sm:px-6 md:order-none md:px-0 md:pt-0">
            <div
              // Lido em voz alta só quando é a pessoa quem troca de look.
              aria-live={playing ? "off" : "polite"}
              className="flex items-end justify-between gap-4 md:block"
            >
              <div key={look.id} className="bs-look-in min-w-0">
                <p className="line-clamp-2 text-base text-white md:text-xl">{look.name}</p>
                <p className="mt-1 text-sm text-white/75 md:mt-2 md:text-base" data-look-price>
                  {look.varies && <span className="text-white/65">A partir de </span>}
                  <span className="font-semibold text-[var(--gold)]">{brl(look.price)}</span>
                </p>
              </div>
              <p className="shrink-0 pb-0.5 text-xs tabular-nums text-white/65 md:hidden">
                <span className="sr-only">Look </span>
                {active + 1} / {count}
              </p>
            </div>

            <Link
              href={`/product/${look.slug}`}
              prefetch={false}
              className="bs-btn bs-btn-primary mt-4 w-full md:mt-7 md:w-auto"
            >
              Comprar este look <ArrowRight size={15} aria-hidden />
              <span className="sr-only">: {look.name}</span>
            </Link>

            {count > 1 && (
              <div className="mt-4 flex items-center gap-2 md:mt-10 md:max-w-sm">
                <div className="flex min-w-0 flex-1 gap-1.5" aria-hidden>
                  {looks.map((item, position) => (
                    <span
                      key={item.id}
                      className="h-[2px] flex-1 overflow-hidden rounded-full bg-white/20"
                    >
                      {position < active && <span className="block h-full bg-white/60" />}
                      {position === active && (
                        <span
                          key={`${cycle}-${active}`}
                          data-look-progress
                          className={`block h-full bg-[var(--gold)] ${paused ? "" : "bs-look-progress"}`}
                          style={{
                            animationDuration: `${SLIDE_MS}ms`,
                            animationPlayState: playing ? "running" : "paused",
                          }}
                          // A própria barra marca o tempo: parou a barra, parou o avanço.
                          onAnimationEnd={() => !reducedMotion() && move(1)}
                        />
                      )}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setPaused((value) => !value)}
                  aria-label={paused ? "Reproduzir os looks" : "Pausar os looks"}
                  className={`${arrow} ml-2 !border-transparent motion-reduce:hidden`}
                >
                  {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
                </button>
                <button type="button" onClick={() => move(-1)} aria-label="Look anterior" className={arrow}>
                  <ChevronLeft size={18} aria-hidden />
                </button>
                <button type="button" onClick={() => move(1)} aria-label="Próximo look" className={arrow}>
                  <ChevronRight size={18} aria-hidden />
                </button>
              </div>
            )}
          </div>
        </div>

        <div
          ref={track}
          className={`bs-looks scrollbar-hide relative flex w-full min-w-0 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain px-4 transition-opacity duration-[260ms] sm:px-6 md:gap-5 md:px-0 ${
            fading ? "opacity-0" : ""
          } scroll-pl-4 sm:scroll-pl-6 md:scroll-pl-0`}
        >
          {looks.map((item, position) => (
            <div
              key={item.id}
              role="group"
              aria-roledescription="look"
              aria-label={`${position + 1} de ${count}`}
              data-look={position === active ? "active" : ""}
              className={`relative aspect-[3/4] shrink-0 snap-start ${
                count === 1 ? "w-full max-w-md" : "w-[var(--look)]"
              }`}
            >
              <Link
                href={`/product/${item.slug}`}
                prefetch={false}
                aria-label={`${item.name}, ${priceText(item)}`}
                className={`relative block h-full overflow-hidden rounded-2xl bg-[#17171a] transition-[transform,opacity] duration-700 ease-out ${
                  position === active ? "" : "origin-left scale-[.93] opacity-45"
                }`}
              >
                {failed.includes(item.id) ? (
                  <span className="flex h-full items-center justify-center p-6 text-center text-sm text-white/65">
                    Foto indisponível no momento
                  </span>
                ) : (
                  position <= reach && (
                    <Image
                      src={resolveImage(item.image)}
                      alt=""
                      fill
                      draggable={false}
                      sizes="(max-width: 440px) 80vw, (max-width: 767px) 352px, (max-width: 1023px) 36vw, (max-width: 1535px) 416px, 480px"
                      onError={() => setFailed((known) => [...known, item.id])}
                      className="object-cover"
                    />
                  )
                )}
              </Link>
            </div>
          ))}
          {/* Sobra no fim, para o último look também encaixar no começo da faixa. */}
          {count > 1 && <span aria-hidden className="w-[calc(100%-var(--look))] shrink-0" />}
        </div>
      </div>
    </section>
  );
}
