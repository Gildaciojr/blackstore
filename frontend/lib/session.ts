/** Sessão do cliente no navegador. A validade real é sempre decidida pela API. */

export type SessionPayload = { userId: string; exp?: number };

export function readToken(token: string): SessionPayload | null {
  try {
    const encoded = token.split(".")[1];
    if (!encoded) return null;
    const json = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
    const data: unknown = JSON.parse(json);
    if (typeof data !== "object" || data === null) return null;
    const { userId, exp } = data as { userId?: unknown; exp?: unknown };
    if (typeof userId !== "string" || !userId) return null;
    if (typeof exp === "number" && exp * 1000 <= Date.now()) return null;
    return { userId, exp: typeof exp === "number" ? exp : undefined };
  } catch {
    return null;
  }
}

/** Cupom e CEP guardados pertencem à sessão que os escolheu. */
export const COUPON_STORAGE_KEY = "bs_coupon";
export const SHIPPING_STORAGE_KEY = "bs_shipping";

export function clearPurchasePreferences() {
  localStorage.removeItem(COUPON_STORAGE_KEY);
  localStorage.removeItem(SHIPPING_STORAGE_KEY);
}

export const GUEST_CART_STORAGE_KEY = "bs_guest_cart";
export const CHECKOUT_PENDING_KEY = "bs_checkout_pending";
export const pendingCartKey = (customerId: string) => `bs_pending:${customerId}`;

/**
 * Itens que já começaram a ser enviados a uma conta saem da sacola do navegador
 * quando ela sai, e voltam quando ela entrar de novo. Ninguém mais os vê.
 */
export function parkAccountItems(keepFor: string | null = null) {
  let items: unknown;
  try {
    items = JSON.parse(localStorage.getItem(GUEST_CART_STORAGE_KEY) ?? "[]");
  } catch {
    return;
  }
  if (!Array.isArray(items)) return;

  const ownerOf = (item: unknown) =>
    typeof item === "object" && item !== null
      ? (item as { syncFor?: unknown }).syncFor
      : undefined;
  const leaving = items.filter((item) => {
    const owner = ownerOf(item);
    return typeof owner === "string" && owner !== keepFor;
  });
  if (leaving.length === 0) return;

  for (const item of leaving) {
    const key = pendingCartKey(String(ownerOf(item)));
    let parked: unknown[] = [];
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(saved)) parked = saved;
    } catch {
      // Conteúdo ilegível é substituído.
    }
    localStorage.setItem(key, JSON.stringify([...parked, item]));
  }
  localStorage.setItem(
    GUEST_CART_STORAGE_KEY,
    JSON.stringify(items.filter((item) => !leaving.includes(item))),
  );
}

/**
 * Fotografa a sessão atual. A função devolvida diz se ela ainda é a mesma: toda
 * continuação assíncrona confere isso antes de mexer em estado ou armazenamento.
 */
export function captureSession(): () => boolean {
  const read = () =>
    typeof window === "undefined"
      ? ""
      : `${localStorage.getItem("bs_token")}|${localStorage.getItem("bs_customer")}`;
  const captured = read();
  return () => read() === captured;
}

export function clearStoredSession() {
  // Só há o que esquecer quando existia uma conta: o visitante mantém as escolhas.
  if (localStorage.getItem("bs_customer")) {
    clearPurchasePreferences();
    localStorage.removeItem(CHECKOUT_PENDING_KEY);
  }
  parkAccountItems();
  localStorage.removeItem("bs_token");
  localStorage.removeItem("bs_customer");
  document.cookie = "bs_token=; path=/; max-age=0";
}

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** Só aceita caminhos da própria loja como destino depois do login. */
export function safeRedirect(value: string | null, fallback = "/account") {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  if (value.includes("\\") || CONTROL_CHARACTERS.test(value)) return fallback;

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://loja.invalid";
  try {
    const target = new URL(value, origin);
    if (target.origin !== origin) return fallback;
    const path = `${target.pathname}${target.search}${target.hash}`;
    return path.startsWith("//") ? fallback : path;
  } catch {
    return fallback;
  }
}

/** Encerra uma sessão recusada pela API e leva ao login, voltando depois à mesma tela. */
export function expireSession() {
  clearStoredSession();
  const here = `${window.location.pathname}${window.location.search}`;
  if (window.location.pathname === "/login") return;
  window.location.assign(`/login?reason=expired&redirect=${encodeURIComponent(here)}`);
}
