"use client";

import { useEffect, useState } from "react";
import { fetchCommunity, fetchItems, type ShareItem } from "@/lib/community";

type Found = { customerId: string; items: ReadonlySet<string> };

const NONE: ReadonlySet<string> = new Set();

/**
 * Itens de pedido desta conta que ainda aceitam uma foto. Sem resposta, o convite só não
 * aparece. Com `null`, nada é pedido.
 */
export function useShareableItems(customerId: string | null): ReadonlySet<string> {
  const [found, setFound] = useState<Found | null>(null);

  useEffect(() => {
    if (!customerId) return;
    const request = new AbortController();
    const load = async () => {
      const first = await fetchCommunity(customerId, request.signal);
      if (!first.enabled) return;
      const items: ShareItem[] = [...first.items];
      for (let next = first.itemsNext; next; ) {
        const page = await fetchItems(customerId, { after: next }, request.signal);
        items.push(...page.items);
        next = page.next;
      }
      if (request.signal.aborted) return;
      setFound({
        customerId,
        items: new Set(items.filter(({ state }) => state === "available").map(({ id }) => id)),
      });
    };
    load().catch(() => undefined);
    return () => request.abort();
  }, [customerId]);

  return found && found.customerId === customerId ? found.items : NONE;
}
