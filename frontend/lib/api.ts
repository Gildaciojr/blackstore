import { expireSession } from "@/lib/session";

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const REQUEST_TIMEOUT_MS = 30_000;

export async function apiFetch<T = unknown>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("bs_token") : null;

  // Só declara o tipo quando há corpo: leituras públicas dispensam a pré-consulta CORS.
  const headers: Record<string, string> = options?.body
    ? { "Content-Type": "application/json" }
    : {};

  /**
   * merge headers externos
   */
  if (options?.headers) {
    const extraHeaders =
      options.headers instanceof Headers
        ? Object.fromEntries(options.headers.entries())
        : (options.headers as Record<string, string>);

    Object.assign(headers, extraHeaders);
  }

  /**
   * auth
   */
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      ...options,
      headers,
      credentials: "include",
    });
  } catch (error) {
    throw new Error(
      error instanceof Error && error.name === "TimeoutError"
        ? "O servidor demorou para responder. Antes de tentar de novo, confira em Minha conta > Pedidos."
        : "Sem conexão com a loja. Verifique sua internet e tente novamente.",
    );
  }

  /**
   * tratamento profissional de erro
   */
  if (!response.ok) {
    let message = "Erro na API";

    try {
      const errorData = await response.json();

      if (
        typeof errorData === "object" &&
        errorData !== null &&
        "message" in errorData
      ) {
        message = String((errorData as { message: unknown }).message);
      }
    } catch {
      // fallback silencioso
    }

    // Token recusado em rota do cliente: a sessão acabou.
    // Uma resposta atrasada de um token antigo não derruba a sessão atual.
    if (
      response.status === 401 &&
      token &&
      headers.Authorization === `Bearer ${token}` &&
      !path.startsWith("/auth/") &&
      localStorage.getItem("bs_token") === token
    ) {
      expireSession();
      message = "Sua sessão expirou. Entre novamente.";
    }

    throw new Error(message);
  }

  // Resposta vazia (ex.: pedido ainda sem pagamento) vira null.
  const body = await response.text();
  const data = (body ? JSON.parse(body) : null) as T;

  return data;
}
