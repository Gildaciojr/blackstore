const API_URL = process.env.NEXT_PUBLIC_API_URL;

if (!API_URL) {
  throw new Error("NEXT_PUBLIC_API_URL não definida");
}

/** Envio de foto de produto. A API confere tipo e tamanho e devolve o endereço gravado. */
export async function uploadProductImage(file: File): Promise<string> {
  const formData = new FormData();
  formData.append("file", file);
  const token = localStorage.getItem("admin_token");
  const response = await fetch(`${API_URL}/upload/product`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });
  if (!response.ok) {
    if (response.status === 401) window.location.href = "/login";
    const failure = (await response.json().catch(() => null)) as { message?: unknown } | null;
    throw new Error(
      response.status === 413
        ? "O arquivo passa do limite de 5 MB."
        : typeof failure?.message === "string"
          ? failure.message
          : "A foto não foi enviada. Tente de novo.",
    );
  }
  const data = (await response.json()) as { filename: string; url: string };
  return data.url;
}

/** Resposta de erro da API. Falha de rede ou tempo esgotado chegam como outro tipo. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const token =
    typeof window !== "undefined" ? localStorage.getItem("admin_token") : null;

  /**
   * usamos Record<string,string>
   * para permitir indexação segura
   */
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  /**
   * headers adicionais
   */
  if (options?.headers) {
    const extraHeaders =
      options.headers instanceof Headers
        ? Object.fromEntries(options.headers.entries())
        : (options.headers as Record<string, string>);

    Object.assign(headers, extraHeaders);
  }

  /**
   * token JWT
   */
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers,
  });

  if (!response.ok) {
    // Na própria tela de entrada, recarregar esconderia o aviso de senha incorreta.
    if (
      response.status === 401 &&
      typeof window !== "undefined" &&
      window.location.pathname !== "/login"
    ) {
      window.location.href = "/login";
    }

    let message = "API error";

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

    throw new ApiError(message, response.status);
  }

  const data = (await response.json()) as T;

  return data;
}

/** Imagem que só o painel pode ver: o endereço exige a sessão e nada fica em cache. */
export async function fetchPrivateImage(path: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${localStorage.getItem("admin_token") ?? ""}` },
    cache: "no-store",
    signal,
  });
  if (!response.ok) {
    if (response.status === 401) window.location.href = "/login";
    throw new ApiError("Imagem indisponível", response.status);
  }
  return response.blob();
}

const UPLOAD_TIMEOUT_MS = 120_000;

/**
 * Formulário com arquivo e andamento do envio, que o fetch não informa. Queda de rede e tempo
 * esgotado chegam como erro comum: não se sabe se a gravação aconteceu.
 */
export function uploadForm<T>(
  path: string,
  form: FormData,
  onProgress: (fraction: number) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", `${API_URL}${path}`);
    request.setRequestHeader("Authorization", `Bearer ${localStorage.getItem("admin_token") ?? ""}`);
    request.timeout = UPLOAD_TIMEOUT_MS;
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    const interrupted = () => reject(new Error("A conexão caiu durante o envio."));
    request.onerror = interrupted;
    request.ontimeout = interrupted;
    request.onload = () => {
      let data: unknown = null;
      try {
        data = JSON.parse(request.responseText);
      } catch {
        // Resposta do caminho até a API, sem o formato dela.
      }
      if (request.status >= 200 && request.status < 300) {
        if (data === null) interrupted();
        else resolve(data as T);
        return;
      }
      if (request.status === 401) window.location.href = "/login";
      const message =
        typeof data === "object" && data !== null && "message" in data ? data.message : null;
      reject(
        new ApiError(
          request.status === 413
            ? "A foto ficou grande demais para o envio."
            : Array.isArray(message)
              ? message.join(" ")
              : typeof message === "string"
                ? message
                : "A foto não foi enviada. Tente de novo.",
          request.status,
        ),
      );
    };
    request.send(form);
  });
}
