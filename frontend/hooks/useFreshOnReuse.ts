"use client";

import { useEffect, useState } from "react";

const seen = new Set<number>();

/**
 * Verdadeiro quando os dados vindos do servidor já foram mostrados antes nesta aba
 * (voltar ou avançar), e portanto precisam ser conferidos de novo.
 */
export function useFreshOnReuse(renderedAt: number) {
  const [reused] = useState(() => typeof window !== "undefined" && seen.has(renderedAt));

  useEffect(() => {
    seen.add(renderedAt);
  }, [renderedAt]);

  return reused;
}
