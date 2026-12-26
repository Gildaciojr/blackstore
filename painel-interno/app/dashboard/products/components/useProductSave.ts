"use client";

import { useCallback, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { refreshResource, updateResource } from "@/lib/resource";
import { isStored, isUnknown, UnconfirmedSave } from "../outcome";
import { createPayload, type ProductDraft, updatePayload } from "../draft";
import type { Product } from "../types/types";

export const PRODUCTS = "/admin/products";

/** Coloca a resposta da API na lista já carregada. */
export const storeProduct = (product: Product) =>
  updateResource<Product[]>(PRODUCTS, (list) =>
    list.some((item) => item.id === product.id)
      ? list.map((item) => (item.id === product.id ? product : item))
      : [product, ...list],
  );

/** Uma requisição parada não deixa a tela presa: vira resultado a conferir. */
const WAIT_MS = 30_000;

/** `recovered`: a resposta se perdeu, mas a releitura mostrou tudo gravado. */
export type Saved = { product: Product; recovered: boolean };

async function readProducts() {
  const list = await apiFetch<Product[]>(PRODUCTS, { signal: AbortSignal.timeout(WAIT_MS) });
  updateResource<Product[]>(PRODUCTS, () => list);
  return list;
}

export function useProductSave() {
  const [saving, setSaving] = useState(false);
  /** O estado só muda no próximo desenho; a trava barra o segundo clique na hora. */
  const lock = useRef(false);
  /** Foto principal de um cadastro sem resposta. Cada envio de foto tem endereço próprio. */
  const pending = useRef<string | null>(null);

  const save = useCallback(async (draft: ProductDraft, saved: Product | null): Promise<Saved | null> => {
    if (lock.current) return null;
    lock.current = true;
    setSaving(true);
    try {
      if (!saved && pending.current) {
        // Antes de cadastrar de novo, confere se a tentativa anterior entrou.
        const list = await readProducts().catch(() => {
          throw new UnconfirmedSave(
            "Ainda sem conexão para conferir o cadastro anterior. Nada novo foi enviado.",
          );
        });
        const found = list.find((item) => item.image === pending.current);
        if (found) return { product: found, recovered: true };
      }
      const changes = saved ? updatePayload(draft, saved) : null;
      const creation = saved ? null : createPayload(draft);
      try {
        const product = await apiFetch<Product>(saved ? `${PRODUCTS}/${saved.id}` : PRODUCTS, {
          method: saved ? "PATCH" : "POST",
          body: JSON.stringify(changes ?? creation),
          signal: AbortSignal.timeout(WAIT_MS),
        });
        storeProduct(product);
        return { product, recovered: false };
      } catch (failure) {
        if (!isUnknown(failure)) {
          // Pode ter sido um conflito: a lista passa a mostrar o valor atual.
          void refreshResource(PRODUCTS);
          throw failure;
        }
        if (creation) pending.current = creation.image;
        const list = await readProducts().catch(() => null);
        if (!list) {
          throw new UnconfirmedSave(
            "Não sabemos se foi salvo: a conexão caiu e não foi possível conferir. Seus dados continuam na tela.",
          );
        }
        const found = saved
          ? list.find((item) => item.id === saved.id && changes && isStored(changes, item))
          : list.find((item) => item.image === creation?.image);
        if (found) return { product: found, recovered: true };
        throw new UnconfirmedSave(
          saved
            ? "Não foi possível confirmar a gravação. Na última leitura, o produto ainda não mostrava estes valores. Confira antes de salvar de novo."
            : "Não foi possível confirmar o cadastro. Na última leitura, o produto ainda não aparecia. Confira a lista antes de tentar de novo.",
        );
      }
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }, []);

  return { save, saving };
}

/** Texto do aviso: um resultado desconhecido nunca é anunciado como "não foi salvo". */
export const saveMessage = (failure: unknown) =>
  failure instanceof UnconfirmedSave
    ? failure.message
    : `Não foi salvo. ${failure instanceof Error ? failure.message : ""}`.trim();
