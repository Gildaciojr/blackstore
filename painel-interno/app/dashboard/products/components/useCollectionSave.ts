"use client";

import { useCallback, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { refreshResource, updateResource } from "@/lib/resource";
import { type Collection, COLLECTIONS, membership, sameIds } from "../collections";
import { isUnknown, UnconfirmedSave } from "../outcome";
import { PRODUCTS } from "./useProductSave";

const WAIT_MS = 30_000;

export async function readCollections() {
  const list = await apiFetch<Collection[]>(COLLECTIONS, { signal: AbortSignal.timeout(WAIT_MS) });
  updateResource<Collection[]>(COLLECTIONS, () => list);
  return list;
}

/** `recovered`: a resposta se perdeu, mas a releitura mostrou tudo gravado. */
type Outcome<T> = { value: T; recovered: boolean };

export function useCollectionSave() {
  const [saving, setSaving] = useState(false);
  /** O estado só muda no próximo desenho; a trava barra o segundo clique na hora. */
  const lock = useRef(false);

  const run = useCallback(
    async <T,>(
      send: () => Promise<T>,
      /** Procura na releitura o que foi enviado. */
      find: (list: Collection[]) => T | undefined,
    ): Promise<Outcome<T> | null> => {
      if (lock.current) return null;
      lock.current = true;
      setSaving(true);
      try {
        return { value: await send(), recovered: false };
      } catch (failure) {
        if (!isUnknown(failure)) throw failure;
        const list = await readCollections().catch(() => null);
        if (!list) {
          throw new UnconfirmedSave(
            "Não sabemos se as coleções foram salvas: a conexão caiu e não foi possível conferir. Sua seleção continua na tela.",
          );
        }
        const value = find(list);
        if (value !== undefined) return { value, recovered: true };
        throw new UnconfirmedSave(
          "Não foi possível confirmar a gravação das coleções. Na última leitura, a sua seleção ainda não aparecia. Ela continua na tela: salve de novo.",
        );
      } finally {
        lock.current = false;
        setSaving(false);
      }
    },
    [],
  );

  /** Troca a seleção inteira de uma coleção, em uma única gravação. */
  const saveCollection = useCallback(
    (base: Collection, productIds: string[]) =>
      run(
        async () => {
          const stored = await apiFetch<Collection>(`${COLLECTIONS}/${base.id}/products`, {
            method: "PUT",
            body: JSON.stringify({ version: base.version, productIds }),
            signal: AbortSignal.timeout(WAIT_MS),
          });
          updateResource<Collection[]>(COLLECTIONS, (list) =>
            list.map((item) => (item.id === stored.id ? stored : item)),
          );
          return stored;
        },
        (list) =>
          list.find((item) => item.id === base.id && sameIds(item.productIds, productIds)),
      ),
    [run],
  );

  /** Coleções de um produto. Nada além da associação é enviado. */
  const saveMembership = useCallback(
    (productId: string, base: string[], ids: string[]) =>
      run(
        async () => {
          const list = await apiFetch<Collection[]>(`${PRODUCTS}/${productId}/collections`, {
            method: "PUT",
            body: JSON.stringify({ collectionIds: ids, expectedCollectionIds: base }),
            signal: AbortSignal.timeout(WAIT_MS),
          }).catch((failure: unknown) => {
            // Pode ter sido um conflito: a tela passa a conhecer a situação atual.
            if (!isUnknown(failure)) void refreshResource(COLLECTIONS);
            throw failure;
          });
          updateResource<Collection[]>(COLLECTIONS, () => list);
          return list;
        },
        (list) => (sameIds(membership(list, productId), ids) ? list : undefined),
      ),
    [run],
  );

  return { saveCollection, saveMembership, saving };
}
