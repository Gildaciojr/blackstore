"use client";

import Image from "next/image";
import { RotateCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { resolveImage } from "@/lib/resolveImage";

/** Espera antes de cada nova tentativa automática de baixar a foto. */
const RETRY_MS = [1200, 4000];

export type PhotoState = "ready" | "failed" | "loading";

/**
 * Foto de um look: superfície estável enquanto baixa, entrada suave quando já está
 * decodificada e novas tentativas se a rede falhar.
 */
export default function LookPhoto({
  id,
  src,
  name,
  requested,
  eager,
  state,
  onState,
}: {
  /** Produto e foto, como o carrossel identifica cada uma. */
  id: string;
  src: string;
  name: string;
  /** Já é a vez desta foto ser baixada. */
  requested: boolean;
  /** Seção próxima da tela: baixa já, sem depender do adiamento do navegador. */
  eager: boolean;
  state: PhotoState;
  onState: (id: string, state: PhotoState) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function handleError() {
    const delay = RETRY_MS[attempt];
    if (delay === undefined) {
      onState(id, "failed");
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setAttempt((value) => value + 1), delay);
  }

  if (state === "failed") {
    return (
      <span className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-2xl bg-[#17171a] p-6 text-center text-sm text-white/65">
        Foto indisponível no momento
        <button
          type="button"
          onClick={() => onState(id, "loading")}
          aria-label={`Tentar carregar de novo a foto de ${name}`}
          className="inline-flex min-h-11 items-center gap-2 px-3 text-xs font-medium text-[var(--gold)]"
        >
          <RotateCw size={14} aria-hidden /> Tentar de novo
        </button>
      </span>
    );
  }

  const waiting = state === "loading";
  return (
    <>
      {waiting && eager && <span aria-hidden data-look-wait className="bs-photo-wait" />}
      {requested && (
        <Image
          key={attempt}
          src={resolveImage(src)}
          alt=""
          fill
          draggable={false}
          loading={eager ? "eager" : "lazy"}
          // Largura real da foto: 80% da faixa, já sem as margens da página.
          sizes="(max-width: 479px) calc(80vw - 25px), (max-width: 767px) 352px, (max-width: 1023px) 36vw, (max-width: 1535px) 416px, 480px"
          // Só é chamado com a foto já decodificada, pronta para pintar.
          onLoad={() => onState(id, "ready")}
          onError={handleError}
          className={`object-cover transition-opacity duration-300 ease-out ${
            waiting && eager ? "opacity-0" : ""
          }`}
        />
      )}
    </>
  );
}
