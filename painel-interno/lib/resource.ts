"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { apiFetch } from "@/lib/api";

/**
 * Leituras compartilhadas entre as telas. Ao voltar para uma lista, a última leitura
 * aparece na hora e é conferida em segundo plano; pedidos iguais simultâneos viram um só.
 * Fica só na memória da aba: recarregar a página ou sair do painel descarta tudo.
 */
type Entry = {
  data?: unknown;
  error: string | null;
  loading: boolean;
  at: number;
};

const EMPTY: Entry = { error: null, loading: true, at: 0 };
/** Trocar de tela em sequência não repete a mesma consulta. */
const FRESH_MS = 5_000;

const entries = new Map<string, Entry>();
const running = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();

function publish(path: string, entry: Entry) {
  entries.set(path, entry);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function request(path: string): Promise<void> {
  const previous = entries.get(path) ?? EMPTY;
  publish(path, { ...previous, loading: true });
  const promise: Promise<void> = apiFetch<unknown>(path)
    .then(
      (data) => {
        // Uma leitura mais nova já começou: a resposta antiga não a substitui.
        if (running.get(path) !== promise) return;
        publish(path, { data, error: null, loading: false, at: Date.now() });
      },
      (failure: unknown) => {
        if (running.get(path) !== promise) return;
        publish(path, {
          ...(entries.get(path) ?? EMPTY),
          error: failure instanceof Error ? failure.message : "Falha na leitura.",
          loading: false,
        });
      },
    )
    .finally(() => {
      if (running.get(path) === promise) running.delete(path);
    });
  running.set(path, promise);
  return promise;
}

/** Lê de novo, mesmo que haja uma leitura em andamento: ela pode ser anterior à gravação. */
export const refreshResource = (path: string) => request(path);

export function useResource<T>(path: string) {
  const entry = useSyncExternalStore(
    subscribe,
    () => entries.get(path) ?? EMPTY,
    () => EMPTY,
  );

  useEffect(() => {
    const current = entries.get(path);
    if (running.has(path)) return;
    if (current?.data !== undefined && !current.error && Date.now() - current.at < FRESH_MS) return;
    void request(path);
  }, [path]);

  const refresh = useCallback(() => request(path), [path]);

  return {
    data: entry.data as T | undefined,
    error: entry.error,
    loading: entry.loading,
    refresh,
  };
}

/** Aplica a resposta de uma gravação à leitura guardada, sem baixar a lista inteira de novo. */
export function updateResource<T>(path: string, change: (data: T) => T) {
  const entry = entries.get(path);
  if (entry?.data === undefined) return;
  // Uma leitura em andamento começou antes da gravação: a resposta dela é descartada.
  running.delete(path);
  publish(path, { data: change(entry.data as T), error: null, loading: false, at: Date.now() });
}
