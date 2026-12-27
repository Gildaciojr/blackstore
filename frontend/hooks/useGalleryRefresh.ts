"use client";

import { useCallback, useEffect, useRef } from "react";

/** Entre conferências automáticas, com a seção ou uma foto aberta à vista. */
const PERIOD_MS = 60_000;
/** Pedidos muito próximos viram um só, feito quando este intervalo termina. */
const MIN_GAP_MS = 5_000;

/**
 * Confere a galeria ao voltar para a aba ou para a página e, enquanto `watching`, de tempos em
 * tempos. Longe da seção, ou com a aba oculta, nada é pedido. Devolve uma conferência manual.
 */
export function useGalleryRefresh(refresh: () => Promise<void>, near: boolean, watching: boolean) {
  const last = useRef(0);
  const later = useRef<ReturnType<typeof setTimeout> | null>(null);

  const check = useCallback(
    (force = false) => {
      if (document.hidden || later.current) return;
      const wait = force ? 0 : last.current + MIN_GAP_MS - Date.now();
      if (wait > 0) {
        later.current = setTimeout(() => {
          later.current = null;
          if (document.hidden) return;
          last.current = Date.now();
          void refresh();
        }, wait);
        return;
      }
      last.current = Date.now();
      void refresh();
    },
    [refresh],
  );

  useEffect(
    () => () => {
      if (later.current) clearTimeout(later.current);
      later.current = null;
    },
    [],
  );

  useEffect(() => {
    if (!near) return;
    const back = () => check();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    window.addEventListener("online", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pageshow", back);
      window.removeEventListener("online", back);
    };
  }, [near, check]);

  useEffect(() => {
    if (!watching) return;
    const timer = setInterval(() => check(), PERIOD_MS);
    return () => clearInterval(timer);
  }, [watching, check]);

  return check;
}
