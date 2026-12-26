"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { Expand } from "lucide-react";
import Modal from "@/components/ui/Modal";

/**
 * Galeria com o deslize do próprio navegador (sem ouvintes de toque), miniaturas,
 * indicadores e ampliação em tela cheia.
 */
export default function ProductGallery({ images, name }: { images: string[]; name: string }) {
  const track = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const [zoom, setZoom] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  /** Primeira foto pronta: só então a vizinha é adiantada, sem disputar a rede com ela. */
  const [primed, setPrimed] = useState(false);
  const active = Math.min(current, images.length - 1);

  function show(index: number) {
    const next = Math.max(0, Math.min(images.length - 1, index));
    setCurrent(next);
    track.current?.scrollTo({ left: track.current.clientWidth * next, behavior: "smooth" });
  }

  return (
    <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-28">
      <div
        role="group"
        aria-roledescription="galeria"
        aria-label={`Fotos de ${name}`}
        className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#17171a]"
      >
        <div
          ref={track}
          tabIndex={0}
          aria-label="Deslize para ver as fotos"
          onScroll={(event) => {
            const { scrollLeft, clientWidth } = event.currentTarget;
            const index = Math.round(scrollLeft / clientWidth);
            if (index !== current) setCurrent(index);
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight") show(active + 1);
            else if (event.key === "ArrowLeft") show(active - 1);
            else return;
            event.preventDefault();
          }}
          className="scrollbar-hide flex snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        >
          {images.map((image, index) => (
            <button
              key={image}
              type="button"
              tabIndex={-1}
              aria-label={`Ampliar foto ${index + 1} de ${images.length}`}
              onClick={() => setZoom(true)}
              className="relative aspect-[4/5] max-h-[60svh] w-full shrink-0 cursor-zoom-in snap-center lg:max-h-none"
            >
              <Image
                src={image}
                alt={index === 0 ? name : `${name} ${index + 1}`}
                fill
                sizes="(max-width: 1023px) 100vw, 50vw"
                className="object-cover [@media(orientation:landscape)_and_(max-height:500px)]:object-contain"
                priority={index === 0}
                // As demais ficam adiadas até a vez: a próxima já espera pronta o deslize.
                {...(index > 0 && primed && index <= active + 1 ? { loading: "eager" as const } : {})}
                onLoad={() => index === 0 && setPrimed(true)}
                fetchPriority={index === 0 ? "high" : "auto"}
              />
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setZoom(true)}
          aria-label="Ampliar foto"
          className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/55 text-white backdrop-blur-md hover:text-[var(--gold)]"
        >
          <Expand size={17} />
        </button>

        {images.length > 1 && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-7 hidden justify-center gap-1.5 sm:flex">
            {images.map((image, index) => (
              <span
                key={image}
                className={`h-1.5 rounded-full transition-all ${index === active ? "w-5 bg-[var(--gold)]" : "w-1.5 bg-white/60"}`}
              />
            ))}
          </div>
        )}
        {/* No celular os próprios indicadores trocam a foto: as miniaturas empurrariam
            o preço e os tamanhos para fora da primeira tela. */}
        {images.length > 1 && (
          <div className="absolute inset-x-14 bottom-2 flex justify-center sm:hidden">
            {images.map((image, index) => (
              <button
                key={image}
                type="button"
                aria-label={`Ver foto ${index + 1}`}
                aria-current={index === active}
                onClick={() => show(index)}
                className="flex h-11 min-w-0 flex-1 max-w-9 items-center justify-center"
              >
                <span
                  className={`h-2 rounded-full shadow-[0_0_4px_rgba(0,0,0,0.8)] transition-all ${index === active ? "w-5 bg-[var(--gold)]" : "w-2 bg-white/80"}`}
                />
              </button>
            ))}
          </div>
        )}
      </div>

      {images.length > 1 && (
        <div className="scrollbar-hide hidden gap-2 overflow-x-auto p-0.5 sm:flex">
          {images.map((image, index) => (
            <button
              key={image}
              type="button"
              aria-label={`Ver foto ${index + 1}`}
              aria-current={index === active}
              onClick={() => show(index)}
              className={`relative h-20 w-16 shrink-0 overflow-hidden rounded-lg border ${
                index === active ? "border-[var(--gold)]" : "border-white/10 opacity-65 hover:opacity-100"
              }`}
            >
              <Image src={image} alt="" fill sizes="64px" className="object-cover" />
            </button>
          ))}
        </div>
      )}

      {zoom && (
        <Modal
          title={`${name}, foto ${active + 1}`}
          variant="full"
          onClose={() => {
            setZoom(false);
            setEnlarged(false);
          }}
        >
          {/* Ampliada, a foto é percorrida com o dedo ou a barra de rolagem. */}
          <div className="min-h-0 flex-1 overflow-auto overscroll-contain">
            <button
              type="button"
              aria-label={enlarged ? "Reduzir foto" : "Aproximar foto"}
              aria-pressed={enlarged}
              onClick={() => setEnlarged((value) => !value)}
              className={`relative block ${enlarged ? "h-[220%] w-[220%] cursor-zoom-out" : "h-full w-full cursor-zoom-in"}`}
            >
              <Image
                src={images[active]}
                alt={name}
                fill
                sizes={enlarged ? "220vw" : "100vw"}
                className="object-contain"
              />
            </button>
          </div>
          {images.length > 1 && (
            <div className="pb-safe flex items-center justify-center gap-6 pt-2 text-sm">
              <button type="button" onClick={() => show(active - 1)} disabled={active === 0} className="min-h-11 px-3 disabled:opacity-30">
                Anterior
              </button>
              <span aria-live="polite">
                {active + 1} de {images.length}
              </span>
              <button type="button" onClick={() => show(active + 1)} disabled={active === images.length - 1} className="min-h-11 px-3 disabled:opacity-30">
                Próxima
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
