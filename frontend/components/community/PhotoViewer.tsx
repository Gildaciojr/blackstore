"use client";

import Link from "next/link";
import { ArrowRight, BadgeCheck, ChevronLeft, ChevronRight, Instagram } from "lucide-react";
import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import {
  instagramUrl,
  photoAlt,
  photoImage,
  type GalleryPhoto,
} from "@/lib/community";
import { healthOf, type FailedPhoto, type Health } from "@/lib/photoRecovery";

const SIZES = "(max-width: 767px) 100vw, 560px";

type ViewerProps = {
  photos: GalleryPhoto[];
  /** A foto escolhida e o lugar que ela ocupava. */
  current: { photo: GalleryPhoto; index: number };
  health: Health;
  onMove: (index: number) => void;
  onFailed: (failure: FailedPhoto) => void;
  onClose: () => void;
};

/** Foto ampliada com o que foi autorizado mostrar e a peça, quando houver. As setas percorrem a galeria inteira. */
export default function PhotoViewer({
  photos,
  current,
  health,
  onMove,
  onFailed,
  onClose,
}: ViewerProps) {
  const [ready, setReady] = useState<string | null>(null);
  const { photo } = current;
  const place = photos.findIndex(({ id }) => id === photo.id);
  const listed = place >= 0;
  // Fora da lista atual, foi retirada: nem a foto nem os dados dela continuam na tela.
  const { version, state } = healthOf(health, photo.id, "large");
  const gone = !listed || state === "lost";
  /** Uma recuperação troca o endereço: a entrada suave vale para cada um. */
  const address = `${photo.id}:${version}`;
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

  /** Quem aparece: a foto de cliente sem nome mantém a identificação da loja. */
  const heading = photo.author ?? (photo.verified ? "Cliente BLACKSTORE" : null);
  /** Só a foto: sem nada a dizer, ela ocupa a janela e a coluna de texto não existe. */
  const bare = !gone && !heading && !photo.instagram && !photo.product;

  const arrow =
    "flex h-11 w-11 items-center justify-center rounded-full border border-white/20 text-white transition-colors hover:border-[var(--gold)] hover:text-[var(--gold)]";

  return (
    <Modal title="Comunidade" variant="card" onClose={onClose}>
      <div
        className={`flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain ${bare ? "" : "md:flex-row"}`}
      >
        <div
          className={`relative min-h-[45dvh] flex-1 bg-black md:min-h-0 ${
            bare
              ? "md:h-[min(33rem,calc(100dvh-13rem))] md:flex-none"
              : "md:h-[min(38rem,calc(100dvh-8rem))] md:flex-[3]"
          }`}
        >
          {gone ? (
            <p className="absolute inset-0 flex items-center justify-center p-8 text-center text-sm text-white/70">
              {listed
                ? "Não foi possível abrir esta foto agora."
                : "Esta foto não está mais disponível."}
            </p>
          ) : state === "ok" ? (
            // Sem o redimensionador da loja: a retirada da foto precisa valer na hora.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={address}
              {...photoImage(photo, "large", version)}
              sizes={SIZES}
              alt={photoAlt(photo)}
              onLoad={() => setReady(address)}
              onError={() => onFailed({ photo, view: "large", version, sizes: SIZES })}
              className={`absolute inset-0 h-full w-full object-contain transition-opacity duration-300 ${
                ready === address ? "opacity-100" : "opacity-0"
              }`}
            />
          ) : null}
        </div>

        <div
          className={`pb-safe flex shrink-0 flex-col justify-between px-5 ${
            bare ? "pt-4 md:px-8" : "gap-6 pt-5 md:flex-[2] md:px-8 md:pt-8"
          }`}
        >
          <div aria-live="polite">
            {!gone && (
              <>
                {heading && (
                  <p className="bs-display break-words text-2xl text-white md:text-3xl">{heading}</p>
                )}
                {photo.instagram && (
                  <a
                    href={instagramUrl(photo.instagram)}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="mt-1 flex min-h-11 w-fit max-w-full items-center gap-2 text-sm text-white/80 transition-colors hover:text-[var(--gold)]"
                  >
                    <Instagram size={17} aria-hidden className="shrink-0" />
                    <span className="min-w-0 break-all">@{photo.instagram}</span>
                    <span className="sr-only"> no Instagram, abre em outra aba</span>
                  </a>
                )}
                {photo.verified && (
                  <p className="mt-2 flex items-center gap-2 text-sm text-[var(--gold)]">
                    <BadgeCheck size={17} aria-hidden /> Compra verificada
                  </p>
                )}
                {photo.product && (
                  <div className={heading || photo.instagram ? "mt-5" : undefined}>
                    <p className="text-xs text-white/65">
                      {photo.verified ? "Peça comprada na loja" : "Peça do look"}
                    </p>
                    <p className="mt-1 text-base text-white">{photo.product.name}</p>
                    {!photo.product.slug && (
                      <p className="mt-2 text-sm text-white/65">Indisponível no momento.</p>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          <div className={`flex items-center gap-3 ${bare ? "pb-4" : ""}`}>
            {!gone && photo.product?.slug && (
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
              <div className={`flex gap-2 ${bare ? "mx-auto" : "ml-auto"}`}>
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
