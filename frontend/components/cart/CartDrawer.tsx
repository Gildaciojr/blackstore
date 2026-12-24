"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Trash2 } from "lucide-react";
import Modal from "@/components/ui/Modal";
import CartIntegrityNotice, { usePendingItems } from "@/components/cart/CartIntegrityNotice";
import PreparationNotice from "@/components/commerce/PreparationNotice";
import WholesaleStatus, { useWholesaleState } from "@/components/commerce/WholesaleStatus";
import { useCart, type CartItem } from "@/store/cart";
import { errorMessage } from "@/store/toast";
import { brl } from "@/lib/format";
import { resolveImage } from "@/lib/resolveImage";

/** Sacola lateral. Usa o mesmo estado e as mesmas regras da página /cart. */
export default function CartDrawer({ onClose }: { onClose: () => void }) {
  const items = useCart((state) => state.items);
  const status = useCart((state) => state.status);
  const syncing = useCart((state) => state.syncing);
  const subtotal = useCart((state) => state.subtotal());
  const discount = useCart((state) => state.discount());
  const coupon = useCart((state) => state.appliedCouponCode);
  const increase = useCart((state) => state.increase);
  const decrease = useCart((state) => state.decrease);
  const removeItem = useCart((state) => state.removeItem);
  const pending = usePendingItems();
  // Os avisos flutuantes ficam atrás do painel; aqui o erro aparece dentro dele.
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<void>, fallback: string) {
    setError(null);
    try {
      await action();
    } catch (problem) {
      setError(errorMessage(problem, fallback));
    }
  }

  const wholesale = useWholesaleState();
  const unavailable = items.some((item) => item.available === 0);
  const blocked =
    status !== "ready" || syncing || pending.length > 0 || unavailable || wholesale.blocked;

  return (
    <Modal title="Sua sacola" variant="right" onClose={onClose}>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
        <CartIntegrityNotice />
        {error && (
          <p role="alert" className="mb-3 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-200">
            {error}
          </p>
        )}

        {items.length === 0 && status === "loading" && (
          <p role="status" className="py-10 text-center text-sm text-white/70">
            Carregando sua sacola...
          </p>
        )}

        {items.length === 0 && status === "ready" && (
          <div className="py-10 text-center">
            <p className="text-sm text-white/70">Sua sacola está vazia.</p>
            <Link href="/catalog" onClick={onClose} className="bs-btn bs-btn-secondary mt-5">
              Explorar catálogo
            </Link>
            <Link href="/cart" onClick={onClose} className="mt-3 block min-h-11 text-sm text-white/70 underline">
              Ver sacola completa
            </Link>
          </div>
        )}

        <ul className="space-y-4">
          {items.map((item) => (
            <DrawerItem key={item.cartItemId} item={item} onRun={run} actions={{ increase, decrease, removeItem }} />
          ))}
        </ul>

        {items.length > 0 && (
          <div className="mt-4 space-y-3">
            <WholesaleStatus onNavigate={onClose} />
            <PreparationNotice />
          </div>
        )}
      </div>

      {items.length > 0 && (
        <div className="pb-safe border-t border-white/10 px-4 pt-4">
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between text-white/75">
              <dt>Subtotal</dt>
              <dd>{brl(subtotal)}</dd>
            </div>
            {discount > 0 && (
              <div className="flex justify-between text-emerald-400">
                <dt>Cupom {coupon}</dt>
                <dd>- {brl(discount)}</dd>
              </div>
            )}
          </dl>
          <p className="mt-1 text-xs text-white/60">Frete calculado pelo CEP no checkout.</p>
          {unavailable && (
            <p className="mt-2 text-sm text-red-300">Remova os itens indisponíveis para continuar.</p>
          )}
          <div className="mt-3 flex flex-col gap-2">
            {blocked ? (
              <button type="button" disabled className="bs-btn bs-btn-primary">
                Finalizar compra
              </button>
            ) : (
              <Link href="/checkout" onClick={onClose} className="bs-btn bs-btn-primary">
                Finalizar compra
              </Link>
            )}
            <Link href="/cart" onClick={onClose} className="bs-btn bs-btn-secondary">
              Ver sacola completa
            </Link>
          </div>
        </div>
      )}
    </Modal>
  );
}

type Actions = {
  increase: (id: string) => Promise<void>;
  decrease: (id: string) => Promise<void>;
  removeItem: (id: string) => Promise<void>;
};

function DrawerItem({
  item,
  onRun,
  actions,
}: {
  item: CartItem;
  onRun: (action: () => Promise<void>, fallback: string) => Promise<void>;
  actions: Actions;
}) {
  const atLimit = item.available === 0;

  return (
    <li className="flex gap-3">
      <div className="relative h-24 w-[4.5rem] shrink-0 overflow-hidden rounded-lg bg-white/5">
        {item.image && (
          <Image src={resolveImage(item.image)} alt="" fill sizes="72px" className="object-cover" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm text-white">{item.name}</p>
        {item.size && <p className="text-xs text-white/65">Tamanho {item.size}</p>}
        {item.channel === "WHOLESALE" && <p className="text-xs text-[var(--gold)]">Atacado</p>}
        <p className="mt-1 text-sm">
          {item.oldPrice && item.oldPrice > item.price && (
            <span className="mr-2 text-white/55 line-through">{brl(item.oldPrice)}</span>
          )}
          <span className="font-semibold text-[var(--gold)]">{brl(item.price)}</span>
        </p>
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="inline-flex items-center rounded-full border border-white/20">
            <button
              type="button"
              aria-label={`Diminuir ${item.name}`}
              onClick={() => void onRun(() => actions.decrease(item.cartItemId), "Não foi possível alterar.")}
              className="h-11 w-11 text-lg"
            >
              −
            </button>
            <output className="min-w-6 text-center text-sm">{item.quantity}</output>
            <button
              type="button"
              aria-label={`Aumentar ${item.name}`}
              disabled={atLimit}
              onClick={() => void onRun(() => actions.increase(item.cartItemId), "Não foi possível alterar.")}
              className="h-11 w-11 text-lg disabled:opacity-30"
            >
              +
            </button>
          </div>
          <button
            type="button"
            aria-label={`Remover ${item.name}`}
            onClick={() => void onRun(() => actions.removeItem(item.cartItemId), "Não foi possível remover.")}
            className="flex h-11 w-11 items-center justify-center text-white/65 hover:text-red-300"
          >
            <Trash2 size={17} />
          </button>
        </div>
      </div>
    </li>
  );
}
