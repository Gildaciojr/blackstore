"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** Espera a página terminar o que importa; o código só é baixado depois disso. */
function whenIdle(action: () => void) {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(action, { timeout: 3_000 });
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(action, 1_000);
  return () => clearTimeout(id);
}

const loadVisits = () => import("@/lib/visits");

/** Conta a página aberta, sem participar da renderização nem dos fluxos de compra. */
export default function VisitCounter() {
  const pathname = usePathname();

  // Sem cancelar: quem troca de página antes da coleta carregar ainda conta as duas, em ordem.
  useEffect(() => {
    whenIdle(
      () =>
        void loadVisits().then(
          (visits) => visits.recordView(pathname),
          () => undefined,
        ),
    );
  }, [pathname]);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let left = false;
    const cancel = whenIdle(
      () =>
        void loadVisits().then(
          (visits) => {
            if (!left) stop = visits.watchActivity();
          },
          () => undefined,
        ),
    );
    return () => {
      left = true;
      cancel();
      stop?.();
    };
  }, []);

  return null;
}
