"use client";

import { useCallback, useState, type CSSProperties } from "react";
import { photoSources, photoUrl, type GalleryPhoto } from "@/lib/community";

/** Foto da galeria: superfície estável enquanto baixa e entrada suave quando chega. */
export default function CommunityPhoto({
  photo,
  requested,
  eager = false,
  missing,
  sizes,
  label,
  decorative = false,
  className = "",
  style,
  onOpen,
  onMissing,
}: {
  photo: GalleryPhoto;
  /** Já é a vez desta foto ser baixada. */
  requested: boolean;
  /** Quem chama já controla a hora: baixa sem o adiamento do navegador. */
  eager?: boolean;
  /** Não respondeu: pode ter sido retirada depois que a página abriu. */
  missing: boolean;
  sizes: string;
  label: string;
  /** Repetição do mural: abre com o toque, mas não existe para o teclado e o leitor de tela. */
  decorative?: boolean;
  className?: string;
  style?: CSSProperties;
  onOpen: () => void;
  onMissing: (id: string) => void;
}) {
  const [ready, setReady] = useState(false);
  // No HTML do servidor a foto pode chegar, ou falhar, antes de o React ouvir os eventos.
  const check = useCallback(
    (image: HTMLImageElement | null) => {
      if (!image?.complete || !image.currentSrc) return;
      if (image.naturalWidth > 0) setReady(true);
      else onMissing(photo.id);
    },
    [onMissing, photo.id],
  );
  const box = `relative block w-full overflow-hidden rounded-2xl bg-[linear-gradient(160deg,#202024,#141416_70%)] ${className}`;

  if (missing) {
    return (
      <span className={`${box} flex items-center justify-center`} style={style} aria-hidden>
        <span className="bs-display text-lg text-white/20">BLACKSTORE</span>
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={decorative ? undefined : label}
      aria-hidden={decorative || undefined}
      tabIndex={decorative ? -1 : undefined}
      data-community-photo={photo.id}
      className={`${box} group cursor-pointer`}
      style={style}
    >
      {requested && (
        // As versões já vêm prontas da API; o redimensionador da loja guardaria cópias.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={check}
          src={photoUrl(photo.id, "medium")}
          srcSet={photoSources(photo, ["small", "medium"])}
          sizes={sizes}
          alt=""
          decoding="async"
          loading={eager ? "eager" : "lazy"}
          draggable={false}
          onLoad={() => setReady(true)}
          onError={() => onMissing(photo.id)}
          className={`absolute inset-0 h-full w-full object-cover object-[center_20%] transition-[opacity,transform] duration-700 ease-out group-hover:scale-[1.03] ${
            ready ? "opacity-100" : "opacity-0"
          }`}
        />
      )}
      <span
        aria-hidden
        className="absolute inset-0 rounded-2xl ring-1 ring-inset ring-white/10 transition-shadow duration-300 group-hover:ring-[var(--gold)]/60"
      />
    </button>
  );
}
