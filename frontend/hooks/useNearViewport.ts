import { useEffect, useRef, useState } from "react";

/** Só passa a verdadeiro quando o cliente chega perto do elemento. */
export function useNearViewport<T extends HTMLElement>(margin = "80px") {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // Quem rolou depressa e já passou do ponto também conta: o conteúdo é montado acima.
        const reached = entries.some(
          (entry) => entry.isIntersecting || entry.boundingClientRect.bottom < 0,
        );
        if (!reached) return;
        observer.disconnect();
        setNear(true);
      },
      { rootMargin: margin },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [margin]);

  return [ref, near] as const;
}
