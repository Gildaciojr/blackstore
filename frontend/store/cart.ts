"use client";

import { create } from "zustand";
import { apiFetch } from "@/lib/api";
import {
  availableUnits,
  MAX_LINE_QUANTITY,
  unitPriceOf,
  retailPriceOf,
  wholesalePriceOf,
  type SalesChannel,
} from "@/lib/commerce";
import {
  captureSession,
  COUPON_STORAGE_KEY,
  GUEST_CART_STORAGE_KEY,
  parkAccountItems,
  pendingCartKey,
  SHIPPING_STORAGE_KEY,
} from "@/lib/session";

const GUEST_CART_ID_PREFIX = "guest:";

export type CartItem = {
  id: string;
  cartItemId: string;
  name: string;
  price: number;
  oldPrice?: number;
  image: string;
  quantity: number;
  variantId?: string | null;
  size?: string | null;
  /** Zero quando a peça não pode ser comprada agora. A loja não recebe quantidades. */
  available?: number;
  /** Ausente nas sacolas gravadas antes do atacado: vale varejo. */
  channel?: SalesChannel;
  /** Preço de varejo da mesma peça, para mostrar a economia. */
  retailPrice?: number;
  /** Peça marcada como atacado que deixou de ser vendida assim. */
  wholesaleUnavailable?: boolean;
  /** Conta para a qual o envio deste item local já começou. */
  syncFor?: string;
  /** Quantidade que a conta já tinha antes do primeiro envio. */
  syncBaseline?: number;
};

export type ShippingOption = {
  name: string;
  method: string;
  price: number;
  deadline: string;
};

export type GuestCartSyncResult = {
  synced: number;
  failed: number;
  errors: string[];
};

type CouponResponse = {
  code: string;
  discount: number;
};

type CartApiItem = {
  id: string;
  quantity: number;
  productId: string;
  customerId: string;
  variantId?: string | null;
  size?: string | null;
  channel?: SalesChannel;
  unitPrice?: number;
  retailPrice?: number;
  wholesaleUnavailable?: boolean;
  product: {
    id: string;
    name: string;
    price: number;
    oldPrice?: number | null;
    image: string;
    stock?: number;
    available?: boolean;
    maxQuantity?: number | null;
  };
  variant?: {
    id: string;
    size: string;
    stock?: number;
    available?: boolean;
    maxQuantity?: number | null;
  } | null;
};

/** Disponibilidade atual do catálogo, para a sacola de quem ainda não entrou. */
type CatalogProduct = {
  id: string;
  price: number;
  stock: number;
  available?: boolean;
  maxQuantity?: number | null;
  wholesalePrice?: number | null;
  variants?: {
    id: string;
    stock: number;
    available?: boolean;
    maxQuantity?: number | null;
    price?: number;
    wholesalePrice?: number | null;
  }[];
};

type CartState = {
  items: CartItem[];

  zipCode: string;
  shippingOptions: ShippingOption[];
  selectedShipping: ShippingOption | null;

  appliedCouponCode: string | null;
  couponPercent: number;

  /** "error" nunca significa sacola vazia: a tela oferece tentar de novo. */
  status: "loading" | "ready" | "error";
  syncing: boolean;
  /** Retira da sacola os itens que não entraram na conta. */
  discardPending: () => void;

  loadCart: () => Promise<void>;
  syncGuestCart: () => Promise<GuestCartSyncResult>;

  /** Lança um erro com a mensagem para o cliente quando não dá para adicionar. */
  addItem: (
    item: Omit<CartItem, "quantity" | "cartItemId">,
    quantity?: number,
  ) => Promise<void>;
  /** Vários tamanhos da mesma peça em uma única operação. */
  addBatch: (
    productId: string,
    channel: SalesChannel,
    /** Mesmo valor no reenvio da mesma compra; outro em uma compra nova. */
    operationId: string,
    lines: (Omit<CartItem, "cartItemId" | "channel" | "id"> & { quantity: number })[],
  ) => Promise<void>;
  /** Só por escolha do cliente: as peças de atacado passam ao preço de varejo. */
  convertToRetail: (expectedRetailCents?: number) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
  increase: (id: string) => Promise<void>;
  decrease: (id: string) => Promise<void>;

  calculateShipping: (zip: string) => Promise<void>;
  selectShipping: (method: string) => void;

  applyCoupon: (code: string) => Promise<void>;
  removeCoupon: () => void;

  clear: () => void;
  /** Esquece a sacola exibida ao sair da conta, sem apagar nada no servidor. */
  reset: () => void;

  count: () => number;
  subtotal: () => number;
  /** Parte da sacola sobre a qual o cupom vale. */
  retailSubtotal: () => number;
  wholesaleCount: () => number;
  /** Quanto o atacado economiza em relação ao varejo. */
  wholesaleSavings: () => number;
  discount: () => number;
  shipping: () => number;
  total: () => number;
};

function getAuthenticatedCustomerId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  const token = localStorage.getItem("bs_token");
  const customerId = localStorage.getItem("bs_customer");

  if (!token || !customerId) {
    return null;
  }

  return customerId;
}

function createGuestCartItemId(
  productId: string,
  variantId?: string | null,
  channel: SalesChannel = "RETAIL",
) {
  const suffix = channel === "WHOLESALE" ? ":atacado" : "";
  return `${GUEST_CART_ID_PREFIX}${productId}:${variantId ?? "base"}${suffix}`;
}

function isGuestCartItemId(id: string) {
  return id.startsWith(GUEST_CART_ID_PREFIX);
}

function isStoredCartItem(value: unknown): value is CartItem {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const item = value as Record<string, unknown>;

  return (
    typeof item.id === "string" &&
    typeof item.cartItemId === "string" &&
    typeof item.name === "string" &&
    typeof item.price === "number" &&
    typeof item.image === "string" &&
    typeof item.quantity === "number" &&
    Number.isInteger(item.quantity) &&
    item.quantity > 0
  );
}

function readGuestCart(): CartItem[] {
  if (typeof window === "undefined") {
    return [];
  }

  const raw = localStorage.getItem(GUEST_CART_STORAGE_KEY);

  if (!raw) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(raw);

    if (!Array.isArray(parsed)) {
      localStorage.removeItem(GUEST_CART_STORAGE_KEY);
      return [];
    }

    return parsed.filter(isStoredCartItem);
  } catch {
    localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    return [];
  }
}

function writeGuestCart(items: CartItem[]) {
  if (typeof window === "undefined") {
    return;
  }

  if (items.length === 0) {
    localStorage.removeItem(GUEST_CART_STORAGE_KEY);
    return;
  }

  localStorage.setItem(GUEST_CART_STORAGE_KEY, JSON.stringify(items));
}

function resolveImage(url: string) {
  if (!url) return "";
  if (url.startsWith("/images")) return url;
  if (url.startsWith("http")) return url;
  return `${process.env.NEXT_PUBLIC_API_URL}${url}`;
}

/** CEP e forma de envio escolhidos; o preço é sempre recalculado pela API. */
function readSavedShipping(): { zip: string; method: string | null } | null {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(SHIPPING_STORAGE_KEY) ?? "null");
    if (typeof data !== "object" || data === null) return null;
    const { zip, method } = data as { zip?: unknown; method?: unknown };
    if (typeof zip !== "string" || !/^\d{8}$/.test(zip)) return null;
    return { zip, method: typeof method === "string" ? method : null };
  } catch {
    return null;
  }
}

function saveShipping(zip: string, method: string | null) {
  localStorage.setItem(SHIPPING_STORAGE_KEY, JSON.stringify({ zip, method }));
}

const UNAVAILABLE_MESSAGE = "Este item está indisponível no momento.";
const LIMIT_MESSAGE = `O limite é de ${MAX_LINE_QUANTITY} peças por tamanho.`;
const STOCK_MESSAGE = "Essa é a quantidade máxima disponível deste item.";

/** Recusa antes de qualquer alteração; nenhum número de estoque é mostrado. */
function assertQuantity(wanted: number, available: number | undefined) {
  if (available !== undefined && available <= 0) throw new Error(UNAVAILABLE_MESSAGE);
  if (wanted > MAX_LINE_QUANTITY) throw new Error(LIMIT_MESSAGE);
  if (available !== undefined && wanted > available) throw new Error(STOCK_MESSAGE);
}

/** Peças de atacado no preço de varejo, sem descartar unidade alguma. */
function asRetail(items: CartItem[]): CartItem[] {
  const merged: CartItem[] = [];
  for (const item of items) {
    const retail: CartItem =
      item.channel === "WHOLESALE"
        ? {
            ...item,
            channel: "RETAIL",
            price: item.retailPrice ?? item.price,
            wholesaleUnavailable: false,
            cartItemId: isGuestCartItemId(item.cartItemId)
              ? createGuestCartItemId(item.id, item.variantId)
              : item.cartItemId,
          }
        : item;
    const twin = merged.findIndex((entry) => samePiece(entry, retail));
    if (twin < 0) {
      merged.push(retail);
      continue;
    }
    const quantity = merged[twin].quantity + retail.quantity;
    if (quantity > MAX_LINE_QUANTITY) {
      const size = item.size ? `, tamanho ${item.size}` : "";
      throw new Error(
        `${item.name}${size} somaria ${quantity} peças no varejo, acima do limite de ${MAX_LINE_QUANTITY}. Reduza a quantidade antes de converter. Nada foi alterado.`,
      );
    }
    merged[twin] = { ...merged[twin], quantity };
  }
  return merged;
}

/** Valor no varejo, em centavos, das peças de atacado. */
export function retailCentsOfWholesale(items: CartItem[]) {
  return items
    .filter((item) => item.channel === "WHOLESALE")
    .reduce(
      (sum, item) => sum + Math.round((item.retailPrice ?? item.price) * 100) * item.quantity,
      0,
    );
}

type Piece = { id: string; variantId?: string | null; channel?: SalesChannel };

/** O mesmo tamanho no varejo e no atacado são linhas separadas. */
function samePiece(a: Piece, b: Piece) {
  return (
    a.id === b.id &&
    (a.variantId ?? null) === (b.variantId ?? null) &&
    (a.channel ?? "RETAIL") === (b.channel ?? "RETAIL")
  );
}

function money(value: number) {
  return Number(value.toFixed(2));
}

/** Atualiza preço e disponibilidade da sacola local a partir do catálogo. */
async function refreshGuestItems(items: CartItem[]): Promise<CartItem[]> {
  if (items.length === 0) return items;
  try {
    const catalog = await apiFetch<CatalogProduct[]>("/products");
    return items.map((item) => {
      const product = catalog.find((entry) => entry.id === item.id);
      if (!product) return { ...item, available: 0 };
      const variants = product.variants ?? [];
      const variant = item.variantId
        ? variants.find((entry) => entry.id === item.variantId)
        : undefined;
      const source = item.variantId ? variant : variants.length > 0 ? undefined : product;
      const channel = item.channel ?? "RETAIL";
      return {
        ...item,
        price: unitPriceOf(product, variant, channel),
        retailPrice: retailPriceOf(product, variant),
        wholesaleUnavailable:
          channel === "WHOLESALE" && wholesalePriceOf(product, variant) === null,
        available: source ? availableUnits(source) : 0,
      };
    });
  } catch {
    return items;
  }
}

function mapApiCartItem(item: CartApiItem): CartItem {
  return {
    id: item.product.id,
    cartItemId: item.id,
    name: item.product.name,
    price: item.unitPrice ?? item.product.price,
    retailPrice: item.retailPrice ?? item.product.price,
    channel: item.channel ?? "RETAIL",
    wholesaleUnavailable: item.wholesaleUnavailable ?? false,
    oldPrice: item.product.oldPrice ?? undefined,
    image: resolveImage(item.product.image),
    quantity: item.quantity,
    variantId: item.variantId ?? null,
    size: item.variant?.size ?? null,
    available: availableUnits(item.variant ?? item.product),
  };
}

/** Itens do navegador que ainda não estão na conta de quem entrou. */
export function isPendingItem(item: CartItem) {
  return isGuestCartItemId(item.cartItemId);
}

/** Impede que dois envios simultâneos da sacola somem os mesmos itens. */
let pendingSync: {
  owner: string;
  sameSession: () => boolean;
  run: Promise<GuestCartSyncResult>;
} | null = null;

/** Só a resposta do pedido mais recente vale; sair da conta invalida todas. */
let loadSequence = 0;
let shippingSequence = 0;
let couponSequence = 0;

/** Cliques repetidos enquanto o mesmo item é enviado não somam de novo. */
const addsInFlight = new Map<string, Promise<void>>();

type QuantityWrite = {
  /** Última quantidade pedida pelo cliente. */
  wanted: number;
  /** Última quantidade confirmada pela API. */
  saved: number;
  run: Promise<void>;
};

/**
 * Cliques seguidos no mesmo item: um envio por vez, sempre com a última quantidade
 * pedida. Envios paralelos podiam chegar fora de ordem e gravar um valor antigo.
 */
const quantityWrites = new Map<string, QuantityWrite>();
const writeKey = (customerId: string, cartItemId: string) => `${customerId}:${cartItemId}`;

/** Uma aba por vez envia a sacola. */
function withCartLock<T>(task: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks) return task();
  return navigator.locks.request("bs-cart-sync", task) as Promise<T>;
}

/** Devolve à sacola os itens guardados quando esta conta saiu. */
function restoreParkedItems(customerId: string) {
  // Itens que já iam para outra conta saem de vista antes de qualquer junção.
  parkAccountItems(customerId);
  const key = pendingCartKey(customerId);
  const raw = localStorage.getItem(key);
  if (!raw) return;

  try {
    const parked: unknown = JSON.parse(raw);
    if (Array.isArray(parked)) {
      // O mesmo produto e tamanho já na sacola é somado ao guardado. O ponto de
      // partida do guardado vale para a soma, então nada se perde nem se repete.
      let merged = readGuestCart();
      for (const item of parked.filter(isStoredCartItem)) {
        const twin = merged.find((entry) => entry.cartItemId === item.cartItemId);
        merged = twin
          ? merged.map((entry) =>
              entry === twin
                ? { ...item, quantity: item.quantity + twin.quantity }
                : entry,
            )
          : [...merged, item];
      }
      writeGuestCart(merged);
    }
  } finally {
    localStorage.removeItem(key);
  }
}

/** Alteração feita direto na conta não pode ser desfeita por um reenvio. */
function shiftBaseline(piece: Piece, delta: number) {
  const items = readGuestCart();
  if (!items.some((item) => samePiece(item, piece) && item.syncBaseline !== undefined)) return;

  writeGuestCart(
    items.map((item) =>
      samePiece(item, piece) && item.syncBaseline !== undefined
        ? { ...item, syncBaseline: Math.max(0, item.syncBaseline + delta) }
        : item,
    ),
  );
}

/**
 * Remove os itens locais que a conta já tem (envio gravado cuja resposta se
 * perdeu) e devolve os que continuam pendentes.
 */
function reconcilePending(customerId: string, server: CartItem[]): CartItem[] {
  const pending = readGuestCart().filter((item) => !item.syncFor || item.syncFor === customerId);
  const delivered = pending.filter(
    (item) =>
      item.syncBaseline !== undefined &&
      (server.find((entry) => samePiece(entry, item))?.quantity ?? 0) >=
        item.syncBaseline + item.quantity,
  );
  if (delivered.length === 0) return pending;

  const done = new Set(delivered.map((item) => item.cartItemId));
  writeGuestCart(readGuestCart().filter((item) => !done.has(item.cartItemId)));
  return pending.filter((item) => !done.has(item.cartItemId));
}

export const useCart = create<CartState>((set, get) => {
  /** Mostra a quantidade pedida e a envia à conta. */
  function writeQuantity(customerId: string, item: CartItem, quantity: number): Promise<void> {
    set({
      items: get().items.map((current) =>
        current.cartItemId === item.cartItemId ? { ...current, quantity } : current,
      ),
    });

    const key = writeKey(customerId, item.cartItemId);
    const running = quantityWrites.get(key);
    if (running) {
      running.wanted = quantity;
      return running.run;
    }

    const sameSession = captureSession();
    const write: QuantityWrite = { wanted: quantity, saved: item.quantity, run: Promise.resolve() };
    // Deixa de valer quando o item é removido ou a sessão muda.
    const active = () => sameSession() && quantityWrites.get(key) === write;

    // Registrado antes de começar: o envio confere se ainda é o do item.
    quantityWrites.set(key, write);
    write.run = (async () => {
      try {
        while (active() && write.wanted !== write.saved) {
          const sending = write.wanted;
          await apiFetch("/cart/update", {
            method: "PATCH",
            body: JSON.stringify({ cartItemId: item.cartItemId, quantity: sending }),
          });
          if (!sameSession()) return;
          shiftBaseline(item, sending - write.saved);
          write.saved = sending;
        }
        if (!active()) return;
        quantityWrites.delete(key);
        void get().loadCart();
      } catch (err) {
        console.error("Erro ao alterar quantidade:", err);
        if (!active()) return;
        quantityWrites.delete(key);
        void get().loadCart();
        throw err;
      } finally {
        if (quantityWrites.get(key) === write) quantityWrites.delete(key);
      }
    })();

    return write.run;
  }

  /** Encerra os envios de um item e espera o que já saiu, antes de removê-lo. */
  async function cancelWrite(customerId: string, cartItemId: string) {
    const key = writeKey(customerId, cartItemId);
    const write = quantityWrites.get(key);
    if (!write) return;
    quantityWrites.delete(key);
    await write.run.catch(() => undefined);
  }

  return {
  items: [],

  zipCode: "",
  shippingOptions: [],
  selectedShipping: null,

  appliedCouponCode: null,
  couponPercent: 0,

  status: "loading",
  syncing: false,

  discardPending: () => {
    writeGuestCart([]);
    set({ items: get().items.filter((item) => !isPendingItem(item)) });
  },

  loadCart: async () => {
    const customerId = getAuthenticatedCustomerId();
    const sequence = ++loadSequence;
    const isCurrent = () =>
      sequence === loadSequence && getAuthenticatedCustomerId() === customerId;

    const savedShipping = typeof window !== "undefined" ? readSavedShipping() : null;
    if (savedShipping && !get().zipCode) {
      // A forma de envio salva é mantida pelo próprio cálculo.
      void get()
        .calculateShipping(savedShipping.zip)
        .catch(() => undefined);
    }

    // Cupom informado antes de recarregar a página é conferido de novo na API.
    const savedCoupon =
      typeof window !== "undefined" ? localStorage.getItem(COUPON_STORAGE_KEY) : null;
    if (savedCoupon && !get().appliedCouponCode) {
      void get()
        .applyCoupon(savedCoupon)
        .catch(() => undefined);
    }

    if (!customerId) {
      const items = readGuestCart();
      set({ items, status: "ready" });
      const refreshed = await refreshGuestItems(items);
      // Só aplica se a sacola não mudou enquanto o catálogo respondia.
      if (isCurrent() && get().items === items) {
        writeGuestCart(refreshed);
        set({ items: refreshed });
      }
      return;
    }

    restoreParkedItems(customerId);
    if (get().status !== "ready") set({ status: "loading" });

    try {
      const data = await apiFetch<CartApiItem[]>(`/cart/${customerId}`);
      // Resposta atrasada, ou de outra conta, é descartada.
      if (!isCurrent()) return;

      // Uma leitura no meio de um envio não desfaz a quantidade que o cliente pediu.
      const server = data.map(mapApiCartItem).map((item) => {
        const write = quantityWrites.get(writeKey(customerId, item.cartItemId));
        return write ? { ...item, quantity: write.wanted } : item;
      });
      // Itens do visitante que não entraram na conta continuam visíveis para revisão.
      set({ items: [...server, ...reconcilePending(customerId, server)], status: "ready" });
    } catch (err) {
      console.error("Erro ao carregar carrinho autenticado:", err);
      if (isCurrent()) set({ status: "error" });
    }
  },

  syncGuestCart: () => {
    const customerId = getAuthenticatedCustomerId();

    if (!customerId) {
      return Promise.reject(new Error("Não é possível sincronizar a sacola sem autenticação"));
    }

    if (pendingSync?.owner === customerId && pendingSync.sameSession()) return pendingSync.run;

    const sameSession = captureSession();
    const abandoned: GuestCartSyncResult = { synced: 0, failed: 0, errors: [] };

    const run = withCartLock(async (): Promise<GuestCartSyncResult> => {
      // A espera pela outra aba pode ter atravessado uma troca de conta.
      if (!sameSession()) return abandoned;
      restoreParkedItems(customerId);
      const items = readGuestCart().filter(
        (item) => !item.syncFor || item.syncFor === customerId,
      );
      const errors: string[] = [];
      let synced = 0;

      if (items.length > 0) {
        set({ syncing: true });
        let server: CartItem[];
        try {
          server = (await apiFetch<CartApiItem[]>(`/cart/${customerId}`)).map(mapApiCartItem);
        } catch (error) {
          if (!sameSession()) return abandoned;
          await get().loadCart();
          return {
            synced: 0,
            failed: items.length,
            errors: [error instanceof Error ? error.message : "Sem conexão com a loja."],
          };
        }

        for (const item of items) {
          if (!sameSession()) break;

          const inAccount = server.find((entry) => samePiece(entry, item))?.quantity ?? 0;
          // O ponto de partida é gravado antes do envio e sobrevive a uma recarga.
          const baseline =
            item.syncBaseline === undefined
              ? inAccount
              : Math.min(item.syncBaseline, inAccount);
          const target = baseline + item.quantity;
          const forget = () =>
            writeGuestCart(
              readGuestCart().filter((entry) => entry.cartItemId !== item.cartItemId),
            );

          writeGuestCart(
            readGuestCart().map((entry) =>
              entry.cartItemId === item.cartItemId
                ? { ...entry, syncFor: customerId, syncBaseline: baseline }
                : entry,
            ),
          );

          if (inAccount >= target) {
            forget();
            synced += 1;
            continue;
          }

          try {
            await apiFetch("/cart/add", {
              method: "POST",
              body: JSON.stringify({
                productId: item.id,
                quantity: item.quantity,
                targetQuantity: target,
                customerId,
                variantId: item.variantId ?? null,
                size: item.size ?? null,
                channel: item.channel ?? "RETAIL",
              }),
            });
            // O item enviado ficou guardado com a conta dele; a sacola agora é
            // de outra pessoa e não é tocada.
            if (!sameSession()) break;
            synced += 1;
            forget();
          } catch (error) {
            if (!sameSession()) break;
            errors.push(
              error instanceof Error
                ? error.message
                : `Não foi possível sincronizar ${item.name}`,
            );
          }
        }
      }

      if (!sameSession()) return abandoned;
      await get().loadCart();
      if (!sameSession()) return abandoned;

      return {
        synced,
        failed: get().items.filter(isPendingItem).length,
        errors,
      };
    }).finally(() => {
      // Só o envio mais recente apaga o próprio indicador.
      if (pendingSync?.run !== run) return;
      pendingSync = null;
      set({ syncing: false });
    });

    pendingSync = { owner: customerId, sameSession, run };
    return run;
  },

  addItem: async (item, quantity = 1) => {
    const customerId = getAuthenticatedCustomerId();
    const current = get().items.find((entry) => samePiece(entry, item));
    const available = item.available ?? current?.available;
    const channel = item.channel ?? "RETAIL";

    assertQuantity((current?.quantity ?? 0) + quantity, available);

    /*
     * VISITANTE: a sacola é local e persistente. Nenhuma reserva de estoque é criada.
     */
    if (!customerId) {
      const guestItems = readGuestCart();
      const exists = guestItems.some((entry) => samePiece(entry, item));

      const updated: CartItem[] = exists
        ? guestItems.map((entry) =>
            samePiece(entry, item)
              ? { ...entry, quantity: entry.quantity + quantity, price: item.price, available }
              : entry,
          )
        : [
            ...guestItems,
            {
              ...item,
              cartItemId: createGuestCartItemId(item.id, item.variantId, channel),
              channel,
              quantity,
              variantId: item.variantId ?? null,
              size: item.size ?? null,
              available,
            },
          ];

      writeGuestCart(updated);
      set({ items: updated });

      return;
    }

    /*
     * CLIENTE AUTENTICADO: o carrinho do servidor soma as quantidades e valida o estoque.
     */
    const key = `${customerId}:${item.id}:${item.variantId ?? ""}:${channel}:${quantity}`;
    const running = addsInFlight.get(key);
    if (running) return running;

    const sameSession = captureSession();
    const request = (async () => {
      // Uma alteração de quantidade ainda em envio não pode apagar esta adição.
      if (current) {
        await quantityWrites.get(writeKey(customerId, current.cartItemId))?.run.catch(() => undefined);
        if (!sameSession()) return;
      }
      try {
        await apiFetch("/cart/add", {
          method: "POST",
          body: JSON.stringify({
            productId: item.id,
            quantity,
            customerId,
            variantId: item.variantId ?? null,
            size: item.size ?? null,
            channel,
          }),
        });
        if (sameSession()) shiftBaseline(item, quantity);
      } finally {
        if (sameSession()) await get().loadCart();
      }
    })().finally(() => addsInFlight.delete(key));

    addsInFlight.set(key, request);
    return request;
  },

  addBatch: async (productId, channel, operationId, lines) => {
    const chosen = lines.filter((line) => line.quantity > 0);
    if (chosen.length === 0) return;
    const customerId = getAuthenticatedCustomerId();
    const find = (variantId?: string | null) =>
      get().items.find((entry) => samePiece(entry, { id: productId, variantId, channel }));

    if (!customerId) {
      for (const line of chosen) {
        assertQuantity((find(line.variantId)?.quantity ?? 0) + line.quantity, line.available);
      }
      let updated = readGuestCart();
      for (const line of chosen) {
        const piece = { id: productId, variantId: line.variantId ?? null, channel };
        updated = updated.some((entry) => samePiece(entry, piece))
          ? updated.map((entry) =>
              samePiece(entry, piece)
                ? { ...entry, quantity: entry.quantity + line.quantity, price: line.price }
                : entry,
            )
          : [
              ...updated,
              {
                ...line,
                ...piece,
                cartItemId: createGuestCartItemId(productId, line.variantId, channel),
              },
            ];
      }
      writeGuestCart(updated);
      set({ items: updated });
      return;
    }

    // O limite da conta é conferido pela API, que sabe se este envio já foi gravado.
    const key = `${customerId}:${operationId}`;
    const running = addsInFlight.get(key);
    if (running) return running;

    const sameSession = captureSession();
    const request = (async () => {
      for (const line of chosen) {
        const current = find(line.variantId);
        if (current) {
          await quantityWrites
            .get(writeKey(customerId, current.cartItemId))
            ?.run.catch(() => undefined);
          if (!sameSession()) return;
        }
      }
      const items = chosen.map((line) => ({
        variantId: line.variantId ?? undefined,
        quantity: line.quantity,
      }));
      try {
        await apiFetch("/cart/add-batch", {
          method: "POST",
          body: JSON.stringify({ customerId, productId, channel, operationId, items }),
        });
        if (sameSession()) {
          for (const line of chosen) {
            shiftBaseline({ id: productId, variantId: line.variantId, channel }, line.quantity);
          }
        }
      } finally {
        if (sameSession()) await get().loadCart();
      }
    })().finally(() => addsInFlight.delete(key));

    addsInFlight.set(key, request);
    return request;
  },

  convertToRetail: async (expectedRetailCents) => {
    const customerId = getAuthenticatedCustomerId();
    const priceChanged = "Os preços de varejo mudaram. Confira o novo total antes de confirmar.";

    if (!customerId) {
      const items = await refreshGuestItems(readGuestCart());
      // Entrou em uma conta enquanto o catálogo respondia.
      if (getAuthenticatedCustomerId()) return;
      if (
        expectedRetailCents !== undefined &&
        retailCentsOfWholesale(items) !== expectedRetailCents
      ) {
        writeGuestCart(items);
        set({ items });
        throw new Error(priceChanged);
      }
      const converted = asRetail(items);
      writeGuestCart(converted);
      set({ items: converted });
      return;
    }

    const sameSession = captureSession();
    // Confere o limite dos itens ainda no navegador antes de alterar qualquer coisa.
    asRetail(readGuestCart());
    await Promise.all(
      [...quantityWrites.values()].map((write) => write.run.catch(() => undefined)),
    );
    // Saiu ou trocou de conta durante a espera: nada é convertido.
    if (!sameSession()) return;
    try {
      await apiFetch("/cart/retail", {
        method: "POST",
        body: JSON.stringify({ expectedRetailCents }),
      });
    } catch (error) {
      if (sameSession()) await get().loadCart();
      throw error;
    }
    if (!sameSession()) return;
    writeGuestCart(asRetail(readGuestCart()));
    await get().loadCart();
  },

  removeItem: async (id) => {
    const customerId = getAuthenticatedCustomerId();

    if (!customerId || isGuestCartItemId(id)) {
      const updated = readGuestCart().filter((item) => item.cartItemId !== id);

      writeGuestCart(updated);

      set({
        items: get().items.filter((item) => item.cartItemId !== id),
      });

      return;
    }

    const removed = get().items.find((item) => item.cartItemId === id);
    const sameSession = captureSession();

    try {
      set({
        items: get().items.filter((item) => item.cartItemId !== id),
      });

      await cancelWrite(customerId, id);
      if (!sameSession()) return;
      await apiFetch(`/cart/${id}`, {
        method: "DELETE",
      });
      if (!sameSession()) return;
      if (removed) shiftBaseline(removed, -removed.quantity);

      void get().loadCart();
    } catch (err) {
      console.error("Erro ao remover item:", err);

      if (!sameSession()) return;
      void get().loadCart();
      throw err;
    }
  },

  increase: async (id) => {
    const customerId = getAuthenticatedCustomerId();
    const target = get().items.find((item) => item.cartItemId === id);

    if (target) assertQuantity(target.quantity + 1, target.available);

    if (!customerId || isGuestCartItemId(id)) {
      const updatedGuest = readGuestCart().map((item) =>
        item.cartItemId === id
          ? {
              ...item,
              quantity: item.quantity + 1,
            }
          : item,
      );

      writeGuestCart(updatedGuest);

      set({
        items: get().items.map((item) =>
          item.cartItemId === id
            ? {
                ...item,
                quantity: item.quantity + 1,
              }
            : item,
        ),
      });

      return;
    }

    if (!target) return;
    await writeQuantity(customerId, target, target.quantity + 1);
  },

  decrease: async (id) => {
    const customerId = getAuthenticatedCustomerId();

    if (!customerId || isGuestCartItemId(id)) {
      const current = readGuestCart().find((item) => item.cartItemId === id);

      if (!current) {
        return;
      }

      if (current.quantity <= 1) {
        await get().removeItem(id);
        return;
      }

      const updatedGuest = readGuestCart().map((item) =>
        item.cartItemId === id
          ? {
              ...item,
              quantity: item.quantity - 1,
            }
          : item,
      );

      writeGuestCart(updatedGuest);

      set({
        items: get().items.map((item) =>
          item.cartItemId === id
            ? {
                ...item,
                quantity: item.quantity - 1,
              }
            : item,
        ),
      });

      return;
    }

    const item = get().items.find((current) => current.cartItemId === id);
    if (!item) return;

    if (item.quantity <= 1) {
      await get().removeItem(id);
      return;
    }

    await writeQuantity(customerId, item, item.quantity - 1);
  },

  calculateShipping: async (zip: string) => {
    const normalizedZip = zip.replace(/\D/g, "");
    const sequence = ++shippingSequence;
    const owner = getAuthenticatedCustomerId();
    const isCurrent = () =>
      sequence === shippingSequence && getAuthenticatedCustomerId() === owner;

    // Valores de outro CEP saem da tela assim que o CEP muda.
    if (normalizedZip !== get().zipCode) {
      set({ zipCode: normalizedZip, shippingOptions: [], selectedShipping: null });
    }

    try {
      const data = await apiFetch<ShippingOption[]>("/shipping/calculate", {
        method: "POST",
        body: JSON.stringify({
          cep: normalizedZip,
        }),
      });
      if (!isCurrent()) return;

      // Mantém a forma de envio já escolhida para o mesmo CEP.
      const saved = readSavedShipping();
      const kept =
        saved?.zip === normalizedZip
          ? data.find((option) => option.method === saved.method)
          : undefined;
      const selected = kept ?? data[0] ?? null;
      saveShipping(normalizedZip, selected?.method ?? null);

      set({
        zipCode: normalizedZip,
        shippingOptions: data,
        selectedShipping: selected,
      });
    } catch (err) {
      if (!isCurrent()) return;
      console.error("Erro ao calcular frete:", err);
      set({ shippingOptions: [], selectedShipping: null });

      throw err;
    }
  },

  selectShipping: (method: string) => {
    const option = get().shippingOptions.find(
      (shippingOption) => shippingOption.method === method,
    );

    if (!option) {
      return;
    }

    saveShipping(get().zipCode, option.method);
    set({
      selectedShipping: option,
    });
  },

  applyCoupon: async (code: string) => {
    const normalizedCode = code.trim().toUpperCase();

    if (!normalizedCode) {
      throw new Error("Cupom inválido");
    }

    const sequence = ++couponSequence;
    const owner = getAuthenticatedCustomerId();
    const coupon = await apiFetch<CouponResponse>(`/coupons/${normalizedCode}`);
    if (sequence !== couponSequence || getAuthenticatedCustomerId() !== owner) return;

    localStorage.setItem(COUPON_STORAGE_KEY, coupon.code);
    set({
      appliedCouponCode: coupon.code,
      couponPercent: coupon.discount,
    });
  },

  removeCoupon: () => {
    couponSequence += 1;
    localStorage.removeItem(COUPON_STORAGE_KEY);
    set({
      appliedCouponCode: null,
      couponPercent: 0,
    });
  },

  clear: () => {
    loadSequence += 1;
    shippingSequence += 1;
    couponSequence += 1;
    if (typeof window !== "undefined") {
      // A sacola local não entra em pedido: nada dela é apagado aqui.
      localStorage.removeItem(COUPON_STORAGE_KEY);
      localStorage.removeItem(SHIPPING_STORAGE_KEY);
    }

    set({
      items: readGuestCart(),
      shippingOptions: [],
      selectedShipping: null,
      zipCode: "",
      appliedCouponCode: null,
      couponPercent: 0,
    });
  },

  reset: () => {
    quantityWrites.clear();
    loadSequence += 1;
    shippingSequence += 1;
    couponSequence += 1;
    set({
      items: [],
      shippingOptions: [],
      selectedShipping: null,
      zipCode: "",
      appliedCouponCode: null,
      couponPercent: 0,
      status: "loading",
      syncing: false,
    });
  },

  count: () => get().items.reduce((sum, item) => sum + item.quantity, 0),

  // Arredondado como na API, para o total da tela bater ao centavo.
  subtotal: () =>
    Number(
      get()
        .items.reduce((sum, item) => sum + item.price * item.quantity, 0)
        .toFixed(2),
    ),

  retailSubtotal: () =>
    money(
      get()
        .items.filter((item) => item.channel !== "WHOLESALE")
        .reduce((sum, item) => sum + item.price * item.quantity, 0),
    ),

  wholesaleCount: () =>
    get()
      .items.filter((item) => item.channel === "WHOLESALE")
      .reduce((sum, item) => sum + item.quantity, 0),

  wholesaleSavings: () =>
    money(
      get()
        .items.filter((item) => item.channel === "WHOLESALE")
        .reduce(
          (sum, item) => sum + ((item.retailPrice ?? item.price) - item.price) * item.quantity,
          0,
        ),
    ),

  discount: () => {
    const subtotal = get().retailSubtotal();
    const percent = get().couponPercent;

    if (subtotal <= 0 || percent <= 0) {
      return 0;
    }

    const raw = subtotal * (percent / 100);

    const value = Number(raw.toFixed(2));

    return value > subtotal ? subtotal : value;
  },

  shipping: () => get().selectedShipping?.price || 0,

  total: () => {
    const subtotal = get().subtotal();
    const discount = get().discount();
    const shipping = get().shipping();

    const total = subtotal - discount + shipping;

    return total < 0 ? 0 : total;
  },
};
});
