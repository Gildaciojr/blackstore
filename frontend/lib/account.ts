/** Leituras e gravações que pertencem a uma conta específica, e não à sessão do momento. */
import { apiFetch } from "@/lib/api";
import { readToken } from "@/lib/session";
import { useAuth } from "@/store/auth";

/** A sessão mudou no caminho: quem pediu já não está na tela, e a resposta é descartada. */
export class AccountChanged extends Error {
  constructor() {
    super("A conta conectada mudou. Confira a sessão e comece de novo.");
    this.name = "AccountChanged";
  }
}

/** Token guardado no navegador, somente se for desta conta. */
export function accountToken(customerId: string) {
  const token = localStorage.getItem("bs_token");
  // Vencido, segue para a API, que encerra a sessão pelo caminho normal.
  const owner = token ? (readToken(token)?.userId ?? localStorage.getItem("bs_customer")) : null;
  if (!token || owner !== customerId) {
    // A tela ainda é da conta anterior: a sessão é relida agora e a área dela se desfaz.
    useAuth.getState().loadSession();
    throw new AccountChanged();
  }
  return token;
}

/**
 * Confere a conta antes de pedir e de novo antes de entregar a resposta, boa ou ruim.
 * `leaving` é a tela que pediu: se ela fechou, a resposta também é descartada.
 */
export async function accountFetch<T>(
  customerId: string,
  path: string,
  { leaving, ...options }: { leaving?: AbortSignal; method?: string } = {},
): Promise<T> {
  const check = () => {
    if (leaving?.aborted) throw new AccountChanged();
    accountToken(customerId);
  };
  check();
  let data: T;
  try {
    data = await apiFetch<T>(path, options);
  } catch (error) {
    // Sessão vencida já foi encerrada pela própria leitura; o aviso dela continua valendo.
    if (leaving?.aborted) throw new AccountChanged();
    throw error;
  }
  check();
  return data;
}
