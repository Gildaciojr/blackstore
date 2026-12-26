"use client";

import Image from "next/image";
import { useState } from "react";
import { ImageOff } from "lucide-react";
import { canOptimize, resolveImage } from "@/lib/image";

type Props = {
  src: string;
  alt?: string;
  /** Largura em pixels usada na tela. */
  size?: number;
  className?: string;
  eager?: boolean;
};

/** Miniatura leve. Se a versão reduzida falhar, tenta o arquivo original antes de desistir. */
export default function Thumb({ src, alt = "", size = 48, className = "", eager }: Props) {
  const [state, setState] = useState({ src, step: 0 });
  const step = state.src === src ? state.step : 0;
  const fail = () => setState({ src, step: step + 1 });
  const box = `block shrink-0 overflow-hidden rounded-lg bg-[var(--surface-2)] ${className}`;
  const original = step > 0 || !canOptimize(src);

  if (!src || step > 1 || (step > 0 && !canOptimize(src))) {
    return (
      <span className={`${box} flex items-center justify-center text-white/45`}>
        <ImageOff size={18} aria-hidden />
      </span>
    );
  }

  return (
    <span className={box}>
      <Image
        key={original ? "original" : "reduzida"}
        src={resolveImage(src)}
        alt={alt}
        width={size}
        height={size}
        sizes={`${size}px`}
        unoptimized={original}
        loading={eager ? "eager" : "lazy"}
        onError={fail}
        className="h-full w-full object-cover object-top"
      />
    </span>
  );
}
