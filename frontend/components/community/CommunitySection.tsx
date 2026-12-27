"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { ArrowRight, Camera, Instagram } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import CommunityPhoto from "@/components/community/CommunityPhoto";
import { useGalleryRefresh } from "@/hooks/useGalleryRefresh";
import { useNearViewport } from "@/hooks/useNearViewport";
import { apiFetch } from "@/lib/api";
import {
  GALLERY_PATH,
  LOOKS_PATH,
  parseGallery,
  photoAlt,
  type Gallery,
  type GalleryPhoto,
} from "@/lib/community";
import { STORE_WHATSAPP_URL } from "@/lib/whatsapp";

/** O movimento e a janela só entram quando a cliente chega perto da seção. */
const PhotoWall = dynamic(() => import("@/components/community/PhotoWall"), { ssr: false });
const PhotoViewer = dynamic(() => import("@/components/community/PhotoViewer"), { ssr: false });

/** Com menos fotos que isto, o movimento repetiria as mesmas o tempo todo. */
export const WALL_MINIMUM = 6;

const WALL_HEIGHT = "h-[27rem] sm:h-[31rem] lg:h-[36rem]";

export default function CommunitySection({
  initialGallery,
  reused,
}: {
  initialGallery: Gallery | null;
  /** Página vinda do cache de navegação: as fotos podem ter mudado. */
  reused: boolean;
}) {
  const [gallery, setGallery] = useState(initialGallery);
  /** A foto aberta e o lugar dela, para as setas continuarem dali se ela sair da galeria. */
  const [open, setOpen] = useState<{ photo: GalleryPhoto; index: number } | null>(null);
  const [missing, setMissing] = useState<string[]>([]);
  const [area, near] = useNearViewport<HTMLDivElement>("70% 0px");

  const stale = initialGallery === null || reused;
  const refresh = useCallback(
    () =>
      apiFetch<unknown>(GALLERY_PATH)
        .then((data) =>
          setGallery((current) => {
            const next = parseGallery(data);
            // Sem novidade, nada é redesenhado e o mural segue de onde está.
            return !next || JSON.stringify(next) === JSON.stringify(current) ? current : next;
          }),
        )
        // Sem resposta, fica o que já está na tela.
        .catch(() => undefined),
    [],
  );

  const section = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = section.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const check = useGalleryRefresh(refresh, near, visible || open !== null);
  useEffect(() => {
    if (near && stale) check(true);
  }, [near, stale, check]);

  // A conexão voltou: as fotos que falharam são pedidas de novo.
  useEffect(() => {
    const retry = () => setMissing([]);
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, []);

  const markMissing = useCallback(
    (id: string) => {
      setMissing((known) => (known.includes(id) ? known : [...known, id]));
      // Pode ter sido retirada: a lista atual diz se ela sai de vez.
      check();
    },
    [check],
  );

  // Desligada no painel: a seção inteira sai da Home.
  if (gallery?.enabled === false) return null;

  const photos = gallery?.photos ?? [];
  const moving = photos.length >= WALL_MINIMUM;
  const show = (index: number) => {
    if (!photos[index]) return;
    setOpen({ photo: photos[index], index });
    check();
  };

  return (
    <section
      ref={section}
      id="comunidade"
      aria-labelledby="comunidade-titulo"
      className="relative overflow-hidden py-10 md:py-16"
    >
      <div className="mx-auto flex max-w-[1500px] flex-col px-4 sm:px-6 md:px-8 lg:grid lg:grid-cols-[minmax(0,8fr)_minmax(17rem,5fr)] lg:items-center lg:gap-16 lg:px-10">
        <div className="contents lg:order-2 lg:block">
          <header className="text-center lg:text-left">
            <p className="text-[11px] font-semibold uppercase text-[var(--gold)]">Comunidade</p>
            <h2 id="comunidade-titulo" className="bs-heading mt-1 text-balance lg:!text-5xl xl:!text-6xl">
              Seu estilo. <span className="text-[var(--gold)]">Nossa inspiração.</span>
            </h2>
            <p className="mt-3 text-sm text-white/70 md:text-base">
              Looks reais de quem veste BLACKSTORE.
            </p>
          </header>

          <div className="order-3 mt-6 flex flex-col items-center gap-2 lg:mt-9 lg:items-start">
            <Link
              href={LOOKS_PATH}
              prefetch={false}
              className="bs-btn bs-btn-primary w-full max-w-sm sm:w-auto"
            >
              <Camera size={16} aria-hidden /> Compartilhar meu look
            </Link>
            <div className="flex flex-wrap items-center justify-center gap-x-6 lg:justify-start">
              <a
                href="https://instagram.com/blackstoreloja1"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 text-sm text-white/75 transition-colors hover:text-[var(--gold)]"
              >
                <Instagram size={16} aria-hidden /> @blackstoreloja1
                <span className="sr-only"> no Instagram</span>
              </a>
              <a
                href={STORE_WHATSAPP_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 text-sm text-white/75 transition-colors hover:text-[var(--gold)]"
              >
                Montar meu look <ArrowRight size={15} aria-hidden />
                <span className="sr-only"> pelo WhatsApp</span>
              </a>
            </div>
          </div>
        </div>

        <div ref={area} className="order-2 mt-6 min-w-0 lg:order-1 lg:mt-0">
          {moving ? (
            // Altura reservada desde o servidor: nada se desloca quando o mural chega.
            <div className={near ? undefined : WALL_HEIGHT}>
              {near && (
                <PhotoWall
                  photos={photos}
                  missing={missing}
                  held={open !== null}
                  heightClass={WALL_HEIGHT}
                  onOpen={show}
                  onMissing={markMissing}
                />
              )}
            </div>
          ) : (
            <FewPhotos photos={photos} missing={missing} onOpen={show} onMissing={markMissing} />
          )}
        </div>
      </div>

      {open && (
        <PhotoViewer
          photos={photos}
          current={open}
          missing={missing}
          onMove={show}
          onMissing={markMissing}
          onClose={() => setOpen(null)}
        />
      )}
    </section>
  );
}

/** Lugar vago na galeria: convida sem fingir que existe uma foto. */
function InviteFrame({ className = "", large = false }: { className?: string; large?: boolean }) {
  return (
    <Link
      href={LOOKS_PATH}
      prefetch={false}
      className={`group flex aspect-[4/5] flex-col items-center justify-center gap-3 rounded-2xl border border-[var(--gold)]/45 bg-[linear-gradient(160deg,#1c1a14,#111113_65%)] p-4 text-center transition-colors hover:border-[var(--gold)] ${className}`}
    >
      <Camera
        size={large ? 28 : 22}
        strokeWidth={1.4}
        aria-hidden
        className="text-[var(--gold)] transition-transform duration-500 group-hover:-translate-y-1"
      />
      <span className={`bs-display text-balance text-white ${large ? "text-2xl sm:text-3xl" : "text-xl"}`}>
        {large ? "O primeiro look pode ser o seu" : "Seu look aqui"}
      </span>
    </Link>
  );
}

const FRAME = "rounded-2xl border border-white/10 bg-[linear-gradient(160deg,#1a1a1d,#101012_70%)]";

function FewPhotos({
  photos,
  missing,
  onOpen,
  onMissing,
}: {
  photos: GalleryPhoto[];
  missing: string[];
  onOpen: (index: number) => void;
  onMissing: (id: string) => void;
}) {
  if (photos.length === 0) {
    return (
      <div className="mx-auto flex max-w-xl items-center justify-center gap-3 sm:gap-5">
        <span aria-hidden className={`${FRAME} aspect-[3/4] w-1/5 translate-y-5`} />
        <InviteFrame large className="w-1/2 shrink-0" />
        <span aria-hidden className={`${FRAME} aspect-[3/4] w-1/5 -translate-y-5`} />
      </div>
    );
  }

  // Um convite completa a composição quando a quantidade é ímpar.
  const tiles = photos.length + (photos.length % 2);
  return (
    <ul
      className={`mx-auto grid grid-cols-2 gap-3 sm:gap-5 ${
        tiles === 2 ? "max-w-xl pb-4" : tiles === 4 ? "max-w-xl md:max-w-none md:grid-cols-4" : "max-w-2xl sm:grid-cols-3"
      }`}
    >
      {photos.map((photo, index) => (
        <li key={photo.id} className={tiles === 2 && index === 1 ? "translate-y-4" : undefined}>
          <CommunityPhoto
            photo={photo}
            requested
            missing={missing.includes(photo.id)}
            sizes={tiles === 2 ? "(max-width: 639px) 46vw, 280px" : "(max-width: 639px) 46vw, 220px"}
            label={`Ver look: ${photoAlt(photo)}`}
            className="aspect-[4/5]"
            onOpen={() => onOpen(index)}
            onMissing={onMissing}
          />
        </li>
      ))}
      {photos.length % 2 === 1 && (
        <li className={tiles === 2 ? "translate-y-4" : undefined}>
          <InviteFrame />
        </li>
      )}
    </ul>
  );
}
