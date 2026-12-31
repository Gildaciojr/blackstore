"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { photoImage, type GalleryPhoto } from "@/lib/community";
import type { FailedPhoto, PhotoHealth } from "@/lib/photoRecovery";

/** Ao voltar para a aba, um carregamento parado há este tempo não vai mais terminar. */
const STALLED_MS = 15_000;

/** Foto da galeria: superfície estável enquanto baixa e entrada suave quando chega. */
export default function CommunityPhoto({
  photo,
  requested,
  eager = false,
  health,
  sizes,
  label,
  decorative = false,
  className = "",
  style,
  onOpen,
  onLoaded,
  onFailed,
}: {
  photo: GalleryPhoto;
  /** Já é a vez desta foto ser baixada. */
  requested: boolean;
  /** Quem chama já controla a hora: baixa sem o adiamento do navegador. */
  eager?: boolean;
  health: PhotoHealth;
  sizes: string;
  label: string;
  /** Repetição do mural: abre com o toque, mas não existe para o teclado e o leitor de tela. */
  decorative?: boolean;
  className?: string;
  style?: CSSProperties;
  onOpen: () => void;
  onLoaded: (id: string) => void;
  onFailed: (failure: FailedPhoto) => void;
}) {
  const { version, state } = health;
  const image = useRef<HTMLImageElement | null>(null);
  const [readyVersion, setReadyVersion] = useState<number | null>(null);
  const ready = readyVersion === version;

  const fail = useCallback(
    () => onFailed({ photo, view: "card", version, sizes }),
    [onFailed, photo, version, sizes],
  );
  const arrive = useCallback(() => {
    setReadyVersion(version);
    onLoaded(photo.id);
  }, [onLoaded, photo.id, version]);
  // No HTML do servidor a foto pode chegar, ou falhar, antes de o React ouvir os eventos.
  const check = useCallback(
    (element: HTMLImageElement | null) => {
      image.current = element;
      if (!element?.complete || !element.currentSrc) return;
      if (element.naturalWidth > 0) arrive();
      else fail();
    },
    [fail, arrive],
  );

  // O aparelho suspenso pode abandonar o carregamento sem avisar.
  const loading = requested && state === "ok" && !ready;
  useEffect(() => {
    if (!loading) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const back = () => {
      clearTimeout(timer);
      if (document.hidden) return;
      timer = setTimeout(() => {
        const box = image.current?.getBoundingClientRect();
        const onScreen = box && box.bottom > 0 && box.top < window.innerHeight;
        if (onScreen && !image.current?.complete) fail();
      }, STALLED_MS);
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pageshow", back);
    };
  }, [loading, fail]);

  const box = `relative block w-full overflow-hidden rounded-2xl bg-[linear-gradient(160deg,#202024,#141416_70%)] ${className}`;

  if (state === "lost") {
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
      {requested && state === "ok" && (
        // As versões já vêm prontas da API; o redimensionador da loja guardaria cópias.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={version}
          ref={check}
          {...photoImage(photo, "card", version)}
          sizes={sizes}
          alt=""
          decoding="async"
          loading={eager ? "eager" : "lazy"}
          draggable={false}
          onLoad={arrive}
          onError={fail}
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
