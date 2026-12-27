"use client";

import Link from "next/link";
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import { photoAlt, photoSources, photoUrl, type GalleryPhoto } from "@/lib/community";

/** Foto ampliada com a peça comprada. As setas percorrem a galeria inteira. */
export default function PhotoViewer({
  photos,
  current,
  missing,
  onMove,
  onMissing,
  onClose,
}: {
  photos: GalleryPhoto[];
  /** A foto escolhida e o lugar que ela ocupava. */
  current: { photo: GalleryPhoto; index: number };
  missing: string[];
  onMove: (index: number) => void;
  onMissing: (id: string) => void;
  onClose: () => void;
}) {
  const [ready, setReady] = useState<string | null>(null);
  const { photo } = current;
  const place = photos.findIndex(({ id }) => id === photo.id);
  const listed = place >= 0;
  // Fora da lista atual, foi retirada: nem a foto nem os dados dela continuam na tela.
  const gone = !listed || missing.includes(photo.id);
  const count = photos.length;
  // Quem saiu deixou o lugar para a seguinte: avançar mostra a que ocupa a posição agora.
  const previous = count ? ((listed ? place : current.index) - 1 + count) % count : 0;
  const next = count ? (listed ? place + 1 : current.index) % count : 0;
  /** Sobra outra foto para mostrar além desta. */
  const others = listed ? count > 1 : count > 0;

  // Na janela toda: ao abrir, o foco está no botão de fechar, fora desta área.
  useEffect(() => {
    if (!others) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      onMove(event.key === "ArrowRight" ? next : previous);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [others, next, previous, onMove]);

  const arrow =
    "flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white transition-colors hover:border-[var(--gold)] hover:text-[var(--gold)]";

  return (
    <Modal title="Comunidade" variant="card" onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain md:flex-row"
      >
        <div className="relative min-h-[45dvh] flex-1 bg-black md:h-[min(38rem,calc(100dvh-8rem))] md:min-h-0 md:flex-[3]">
          {gone ? (
            <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-white/70">
              Esta foto não está mais disponível.
            </p>
          ) : (
            // Sem o redimensionador da loja: a retirada da foto precisa valer na hora.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={photo.id}
              src={photoUrl(photo.id, "large")}
              srcSet={photoSources(photo, ["medium", "large"])}
              sizes="(max-width: 767px) 100vw, 560px"
              alt={photoAlt(photo)}
              onLoad={() => setReady(photo.id)}
              onError={() => onMissing(photo.id)}
              className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${
                ready === photo.id ? "opacity-100" : "opacity-0"
              }`}
            />
          )}
        </div>

        <div className="pb-safe flex shrink-0 flex-col justify-between gap-6 px-5 pt-5 md:flex-[2] md:px-8 md:pt-8">
          <div aria-live="polite">
            {!gone && (
              <>
                <p className="bs-display text-2xl text-white md:text-3xl">
                  {photo.author ?? "Cliente BLACKSTORE"}
                </p>
                <p className="mt-2 inline-flex items-center gap-2 text-sm text-[var(--gold)]">
                  <BadgeCheck size={17} aria-hidden /> Compra verificada
                </p>
                <p className="mt-5 text-xs text-white/65">Peça comprada na loja</p>
                <p className="mt-1 text-base text-white">{photo.product.name}</p>
                {!photo.product.slug && (
                  <p className="mt-2 text-sm text-white/65">Indisponível no momento.</p>
                )}
              </>
            )}
          </div>

          <div className="flex items-center gap-3">
            {!gone && photo.product.slug && (
              <Link
                href={`/product/${photo.product.slug}`}
                prefetch={false}
                className="bs-btn bs-btn-primary min-w-0 flex-1 !px-4"
              >
                Ver produto <ArrowRight size={15} aria-hidden />
                <span className="sr-only">: {photo.product.name}</span>
              </Link>
            )}
            {others && (
              <div className="ml-auto flex gap-2">
                <button type="button" onClick={() => onMove(previous)} aria-label="Look anterior" className={arrow}>
                  <ChevronLeft size={18} aria-hidden />
                </button>
                <button type="button" onClick={() => onMove(next)} aria-label="Próximo look" className={arrow}>
                  <ChevronRight size={18} aria-hidden />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
