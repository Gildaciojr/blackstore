"use client";

import { useEffect, useRef } from "react";

/** Repete a leitura enquanto a aba está à vista e confere na volta a ela. */
export function usePolling(refresh: () => Promise<void>, every: number) {
  const last = useRef(0);

  useEffect(() => {
    last.current = Date.now();
    let left = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const next = () => {
      clearTimeout(timer);
      if (left || document.hidden) return;
      const wait = Math.max(0, last.current + every - Date.now());
      timer = setTimeout(() => {
        last.current = Date.now();
        // A próxima só é marcada quando esta termina: um servidor lento não acumula pedidos.
        void refresh().finally(next);
      }, wait);
    };
    next();
    document.addEventListener("visibilitychange", next);
    return () => {
      left = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", next);
    };
  }, [refresh, every]);
}
