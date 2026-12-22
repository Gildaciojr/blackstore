"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { isPendingItem, useCart } from "@/store/cart";
import { useAuth } from "@/store/auth";
import { CHECKOUT_PENDING_KEY } from "@/lib/session";
import { errorMessage, notify } from "@/store/toast";

function subscribeToStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

/** Há itens do navegador que ainda não estão na conta de quem entrou. */
export function usePendingItems() {
  const user = useAuth((state) => state.user);
  const items = useCart((state) => state.items);
  return user ? items.filter(isPendingItem) : [];
}

/** Avisos que impedem de confundir falha com sacola vazia ou de comprar faltando itens. */
export default function CartIntegrityNotice() {
  const pending = usePendingItems();
  const { status, syncing, loadCart, syncGuestCart, discardPending } = useCart();
  // Relido a cada atualização da sacola; no servidor é sempre falso.
  const unconfirmed = useSyncExternalStore(
    subscribeToStorage,
    () => localStorage.getItem(CHECKOUT_PENDING_KEY) !== null,
    () => false,
  );

  async function retry() {
    try {
      const result = await syncGuestCart();
      if (result.failed > 0) {
        notify.error(result.errors[0] ?? "Alguns itens ainda não entraram na sua conta.");
      } else {
        notify.success("Sacola sincronizada com a sua conta.");
      }
    } catch (error) {
      notify.error(errorMessage(error, "Não foi possível sincronizar agora."));
    }
  }

  return (
    <>
      {status === "error" && (
        <div role="alert" className="mb-6 rounded-2xl border border-red-400/50 bg-red-500/10 p-4">
          <p className="text-sm text-white">
            Não foi possível carregar a sua sacola. Seus itens não foram apagados.
          </p>
          <button type="button" onClick={() => void loadCart()} className="mt-3 min-h-11 rounded-full px-6 py-3 text-xs uppercase tracking-widest disabled:opacity-50 bg-[var(--gold)] text-black">
            Carregar de novo
          </button>
        </div>
      )}

      {pending.length > 0 && (
        <div role="alert" className="mb-6 rounded-2xl border border-orange-400/50 bg-orange-500/10 p-4">
          <p className="text-sm font-medium text-white">
            {pending.length === 1
              ? "1 item ainda não entrou na sua conta."
              : `${pending.length} itens ainda não entraram na sua conta.`}{" "}
            Sincronize ou remova para finalizar a compra.
          </p>
          <ul className="mt-2 space-y-1 text-sm text-white/75">
            {pending.map((item) => (
              <li key={item.cartItemId} className="break-words">
                {item.quantity} × {item.name}
                {item.size ? ` (tamanho ${item.size})` : ""}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={syncing}
              onClick={() => void retry()}
              className="min-h-11 rounded-full px-6 py-3 text-xs uppercase tracking-widest disabled:opacity-50 bg-[var(--gold)] text-black"
            >
              {syncing ? "Sincronizando..." : "Tentar sincronizar"}
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={discardPending}
              className="min-h-11 rounded-full px-6 py-3 text-xs uppercase tracking-widest disabled:opacity-50 border border-white/30 text-white"
            >
              Remover pendentes
            </button>
          </div>
        </div>
      )}

      {unconfirmed && (
        <div role="status" className="mb-6 rounded-2xl border border-[var(--gold)]/50 bg-[var(--gold)]/10 p-4 text-sm text-white">
          Não recebemos a confirmação do seu último pedido. Antes de comprar de novo,{" "}
          <Link
            href="/account/orders"
            onClick={() => localStorage.removeItem(CHECKOUT_PENDING_KEY)}
            className="font-medium text-[var(--gold)] underline underline-offset-4"
          >
            confira em Meus pedidos
          </Link>
          .
        </div>
      )}
    </>
  );
}
