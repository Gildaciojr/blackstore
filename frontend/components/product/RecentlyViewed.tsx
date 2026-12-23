"use client";

import { useEffect, useState } from "react";
import ProductRail from "@/components/product/ProductRail";
import { useNearViewport } from "@/hooks/useNearViewport";
import { fetchCatalog, isAvailable } from "@/lib/liveCatalog";
import type { Product } from "@/lib/parseProduct";
import {
  affectsHistory,
  clearVisits,
  currentOwner,
  readVisits,
  RECENT_SHOWN,
  recordVisit,
  type Visit,
} from "@/lib/recentlyViewed";
import { useAuth } from "@/store/auth";

type Props = {
  /** Produto aberto: é registrado como visitado e fica fora da lista. */
  currentId?: string;
  /** Quantidade mínima de itens disponíveis para a seção aparecer. */
  minimum?: number;
  /** Catálogo já consultado pela própria página, para não pedir duas vezes. */
  catalog?: Product[] | null;
};

export default function RecentlyViewed({ currentId, minimum = 1, catalog: shared }: Props) {
  const userId = useAuth((state) => state.user?.id ?? null);
  const [anchor, near] = useNearViewport<HTMLDivElement>();
  /** A lista anda junto do dono: outra conta nunca é desenhada com ela. */
  const [history, setHistory] = useState<{
    userId: string | null;
    owner: string | null;
    visits: Visit[];
  }>({ userId: null, owner: null, visits: [] });
  const visits = history.userId === userId ? history.visits : [];
  const [fetched, setFetched] = useState<Product[] | null>(null);
  const ownsCatalog = shared === undefined;
  const catalog = ownsCatalog ? fetched : shared;

  // O registro acontece ao abrir o produto, não quando a conta muda em outra aba.
  useEffect(() => {
    if (currentId) recordVisit(currentOwner(), currentId);
  }, [currentId]);

  useEffect(() => {
    let active = true;
    const load = () => {
      if (!active) return;
      const owner = currentOwner();
      setHistory({
        userId,
        owner,
        visits: readVisits(owner).filter((visit) => visit.id !== currentId),
      });
    };
    // Lido do navegador depois de montar, quando a conta muda e quando outra aba grava.
    queueMicrotask(load);
    const onStorage = (event: StorageEvent) => {
      if (affectsHistory(event.key)) load();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.removeEventListener("storage", onStorage);
    };
  }, [currentId, userId]);

  const wanted = ownsCatalog && near && visits.length >= minimum;
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    fetchCatalog()
      .then((products) => {
        if (active) setFetched(products);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [wanted]);

  const products = visits
    .flatMap((visit) => catalog?.find((item) => item.id === visit.id) ?? [])
    .filter(isAvailable)
    .slice(0, RECENT_SHOWN);

  return (
    <div ref={anchor}>
      {products.length >= minimum && (
        <ProductRail
          title="Vistos recentemente"
          products={products}
          action={
            <button
              type="button"
              onClick={() => {
                clearVisits(history.owner);
                setHistory((current) => ({ ...current, visits: [] }));
              }}
              className="min-h-11 px-2 text-xs text-white/70 underline underline-offset-4 hover:text-[var(--gold)]"
            >
              Limpar histórico
            </button>
          }
        />
      )}
    </div>
  );
}
