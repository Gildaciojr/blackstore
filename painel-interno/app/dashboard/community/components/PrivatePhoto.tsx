"use client";

import { useEffect, useRef, useState } from "react";
import { ImageOff } from "lucide-react";
import { fetchPrivateImage } from "@/lib/api";

type Props = {
  id: string;
  size: "small" | "large";
  alt: string;
  available: boolean;
  className?: string;
};

/** Foto protegida: só é pedida perto da tela e sempre com a sessão do painel. */
export default function PrivatePhoto({ id, size, alt, available, className = "" }: Props) {
  const box = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = box.current;
    if (!element || !available) return;
    const request = new AbortController();
    let address: string | null = null;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        fetchPrivateImage(`/admin/community/photos/${id}/${size}`, request.signal)
          .then((blob) => {
            if (request.signal.aborted) return;
            address = URL.createObjectURL(blob);
            setUrl(address);
          })
          .catch(() => {
            if (!request.signal.aborted) setFailed(true);
          });
      },
      { rootMargin: "300px" },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      request.abort();
      if (address) URL.revokeObjectURL(address);
      setUrl(null);
      setFailed(false);
    };
  }, [id, size, available]);

  const gone = !available || failed;
  return (
    <span
      ref={box}
      className={`flex items-center justify-center overflow-hidden bg-[var(--surface-2)] text-white/45 ${
        !url && !gone ? "skeleton" : ""
      } ${className}`}
    >
      {url && (
        // Endereço local de uma foto protegida: o redimensionador guardaria uma cópia.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={alt}
          className={`h-full w-full ${size === "small" ? "object-cover object-[center_20%]" : "object-contain"}`}
        />
      )}
      {gone && (
        <span className="flex flex-col items-center gap-2 p-3 text-center text-xs">
          <ImageOff size={20} aria-hidden />
          {available ? "Não foi possível carregar" : "Arquivo apagado"}
        </span>
      )}
    </span>
  );
}
