/** Produtos visitados neste aparelho: só identificador e data, separados por conta. */

import { readToken } from "@/lib/session";

export type Visit = { id: string; at: number };

export const RECENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const RECENT_SHOWN = 8;
/** Um a mais do que se exibe: o produto aberto não aparece na própria lista. */
const RECENT_STORED = RECENT_SHOWN + 1;
/** Lista antiga, sem dono nem validade, com nome e preço do produto. */
const LEGACY_KEY = "bs_recent_products";

export const recentKey = (customerId: string | null) => `bs_recent:${customerId || "guest"}`;

const isVisit = (value: unknown): value is Visit =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as Visit).id === "string" &&
  Number.isFinite((value as Visit).at);

/** Só o que não venceu, sem repetição, do mais recente para o mais antigo. */
export function freshVisits(data: unknown, now: number): Visit[] {
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  return data
    .filter(isVisit)
    .filter((visit) => visit.at > now - RECENT_TTL_MS && visit.at <= now + 60_000)
    .sort((a, b) => b.at - a.at)
    .filter((visit) => !seen.has(visit.id) && Boolean(seen.add(visit.id)))
    .slice(0, RECENT_STORED);
}

function parse(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "[]");
  } catch {
    return [];
  }
}

function write(key: string, visits: Visit[]) {
  try {
    if (visits.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(visits));
  } catch {
    // Armazenamento cheio ou bloqueado: a loja segue sem o histórico.
  }
}

/**
 * Dono do histórico: a conta com sessão ainda válida, ou o visitante (null). Um token
 * vencido não abre o histórico da conta. Armazenamento bloqueado vale como visitante.
 */
export function currentOwner(): string | null {
  try {
    const token = localStorage.getItem("bs_token");
    return token ? (readToken(token)?.userId ?? null) : null;
  } catch {
    return null;
  }
}

/** Mudanças feitas em outra aba que alteram o que esta deve mostrar. */
export const affectsHistory = (key: string | null) =>
  key === null || key === "bs_token" || key === "bs_customer" || key.startsWith("bs_recent:");

function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Armazenamento bloqueado: não há o que apagar.
  }
}

export function readVisits(owner: string | null, now = Date.now()): Visit[] {
  if (typeof window === "undefined") return [];
  remove(LEGACY_KEY);
  const key = recentKey(owner);
  const visits = freshVisits(parse(key), now);
  write(key, visits);
  return visits;
}

export function recordVisit(owner: string | null, id: string, now = Date.now()) {
  const others = readVisits(owner, now).filter((visit) => visit.id !== id);
  write(recentKey(owner), [{ id, at: now }, ...others].slice(0, RECENT_STORED));
}

export function clearVisits(owner: string | null) {
  remove(recentKey(owner));
}
