"use client";

import { brl } from "@/lib/format";
import Image from "next/image";
import Link from "next/link";
import { useCart } from "@/store/cart";
import { useEffect, useState } from "react";
import { errorMessage, notify } from "@/store/toast";
import { formatCep } from "@/lib/validation";
import CartIntegrityNotice, { usePendingItems } from "@/components/cart/CartIntegrityNotice";

export default function CartPage() {
  const {
    items,
    increase,
    decrease,
    removeItem,
    loadCart,
    calculateShipping,
    selectShipping,
    shippingOptions,
    selectedShipping,
    subtotal,
    shipping,
    total,
    discount,
    appliedCouponCode,
    applyCoupon,
    removeCoupon,
    zipCode,
    status,
    syncing,
  } = useCart();
  const pending = usePendingItems();

  const [zip, setZip] = useState("");

  // 🔥 NOVO (cupom)
  const [couponInput, setCouponInput] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [zipLoading, setZipLoading] = useState(false);
  const [busyItem, setBusyItem] = useState<string | null>(null);

  // Itens que não podem ser comprados como estão.
  const blocked = items.filter(
    (item) => item.available !== undefined && item.quantity > item.available,
  );

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  // 🔥 sincroniza cupom com store
  useEffect(() => {
    if (appliedCouponCode) {
      setCouponInput(appliedCouponCode);
    }
  }, [appliedCouponCode]);

  // CEP informado antes de recarregar a página.
  useEffect(() => {
    if (zipCode) setZip(formatCep(zipCode));
  }, [zipCode]);

  async function handleApplyCoupon() {
    if (!couponInput.trim()) return;

    try {
      setCouponLoading(true);
      await applyCoupon(couponInput);
    } catch (err) {
      setCouponInput("");
      notify.error(errorMessage(err, "Erro ao aplicar cupom"));
    } finally {
      setCouponLoading(false);
    }
  }

  // 🔥 MÁSCARA DO CEP
  function handleZipChange(e: React.ChangeEvent<HTMLInputElement>) {
    setZip(formatCep(e.target.value));
  }

  async function handleShipping() {
    const normalizedZip = zip.replace(/\D/g, "");

    if (normalizedZip.length !== 8) {
      notify.error(normalizedZip ? "Digite um CEP válido" : "Digite seu CEP");
      return;
    }

    setZipLoading(true);
    try {
      await calculateShipping(normalizedZip);
    } catch (err) {
      notify.error(errorMessage(err, "Não foi possível calcular o frete."));
    } finally {
      setZipLoading(false);
    }
  }

  async function changeItem(id: string, action: (id: string) => Promise<void>) {
    setBusyItem(id);
    try {
      await action(id);
    } catch (err) {
      notify.error(errorMessage(err, "Não foi possível atualizar a sacola."));
    } finally {
      setBusyItem(null);
    }
  }

  function goToCheckout() {
    if (syncing || status !== "ready") {
      notify.error("Aguarde a sacola terminar de carregar.");
      return;
    }

    if (pending.length > 0) {
      notify.error("Sincronize ou remova os itens pendentes antes de finalizar.");
      return;
    }

    if (blocked.length > 0) {
      notify.error("Ajuste os itens sem estoque antes de continuar.");
      return;
    }

    if (!selectedShipping) {
      notify.error("Calcule e selecione o frete antes de continuar");
      document.getElementById("cart-zip")?.focus();
      return;
    }

    window.location.href = "/checkout";
  }

  if (items.length === 0 && status !== "ready") {
    return (
      // A chave evita que o navegador trate a tela seguinte como um deslocamento desta.
      <section key="carregando" className="max-w-xl mx-auto px-4 pt-10 md:pt-16 pb-24 text-center">
        <CartIntegrityNotice />
        {status === "loading" && (
          <p role="status" className="text-sm text-white/70">
            Carregando sua sacola...
          </p>
        )}
      </section>
    );
  }

  if (items.length === 0) {
    return (
      <section className="pt-10 md:pt-16 pb-24 text-center px-6">
        <CartIntegrityNotice />
        <h1 className="text-3xl md:text-5xl tracking-widest uppercase bs-title">
          Carrinho vazio
        </h1>

        <p className="mt-6 text-white/60">
          Adicione produtos para continuar sua experiência premium.
        </p>

        <Link
          href="/catalog"
          className="mt-10 inline-block px-10 py-4 rounded-full bg-[var(--gold)] text-black text-xs tracking-[0.35em] uppercase hover:scale-105 transition"
        >
          Explorar catálogo
        </Link>
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 md:px-8 pt-4 md:pt-8 pb-32 lg:pb-24">
      {/* HEADER */}
      <p className="text-white/65 uppercase text-xs tracking-[0.4em] mb-4">
        Checkout seguro
      </p>

      <h1 className="text-3xl md:text-5xl tracking-widest uppercase mb-10 bs-title">
        Seu carrinho
      </h1>

      <CartIntegrityNotice />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        {/* ITENS */}
        <div className="lg:col-span-2 space-y-6">
          {items.map((item) => (
            <div
              key={item.cartItemId}
              className="
                flex gap-4 md:gap-8 
                p-4 md:p-6 
                rounded-2xl 
                bg-white/[0.02] 
                border border-white/10 
                hover:border-[var(--gold)]/30 
                transition-all duration-300
              "
            >
              <div className="relative w-24 sm:w-28 md:w-40 shrink-0 aspect-[3/4] self-start overflow-hidden rounded-xl">
                <Image
                  src={item.image}
                  alt={item.name}
                  fill
                  className="object-cover"
                />
              </div>

              <div className="min-w-0 flex-1 flex flex-col justify-between">
                <div>
                  <h2 className="uppercase tracking-widest text-xs md:text-sm text-white/90">
                    {item.name}
                  </h2>

                  {item.size && (
                    <p className="mt-2 text-[11px] uppercase tracking-widest text-white/60">
                      Tamanho: {item.size}
                    </p>
                  )}

                  <p className="mt-2 text-[var(--gold)] text-lg md:text-xl font-medium">
                    {brl(item.price)}
                  </p>

                  {item.available !== undefined && item.quantity > item.available && (
                    <p role="alert" className="mt-2 text-xs text-red-400">
                      {item.available === 0
                        ? "Indisponível no momento. Remova para continuar."
                        : `Só há ${item.available} em estoque. Diminua a quantidade.`}
                    </p>
                  )}
                  {item.available !== undefined &&
                    item.available > 0 &&
                    item.quantity === item.available && (
                      <p className="mt-2 text-xs text-orange-300">Quantidade máxima em estoque.</p>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 mt-6">
                  <div className="flex items-center gap-3 text-sm">
                    <button
                      aria-label={`Diminuir quantidade de ${item.name}`}
                      disabled={busyItem === item.cartItemId}
                      onClick={() => changeItem(item.cartItemId, decrease)}
                      className="disabled:opacity-30 w-11 h-11 border border-white/20 rounded-full hover:border-[var(--gold)] transition"
                    >
                      −
                    </button>

                    <span className="min-w-[20px] text-center">
                      {item.quantity}
                    </span>

                    <button
                      aria-label={`Aumentar quantidade de ${item.name}`}
                      disabled={
                        busyItem === item.cartItemId ||
                        (item.available !== undefined && item.quantity >= item.available)
                      }
                      onClick={() => changeItem(item.cartItemId, increase)}
                      className="disabled:opacity-30 w-11 h-11 border border-white/20 rounded-full hover:border-[var(--gold)] transition"
                    >
                      +
                    </button>
                  </div>

                  <button
                    onClick={() => changeItem(item.cartItemId, removeItem)}
                    disabled={busyItem === item.cartItemId}
                    className="min-h-11 px-1 text-red-400 text-[11px] uppercase tracking-widest hover:text-red-300 transition"
                  >
                    Remover
                  </button>
                </div>
              </div>
            </div>
          ))}

          {/* 🔥 UPSELL */}
          <div className="mt-6 p-6 rounded-2xl border border-white/10 bg-white/[0.02] backdrop-blur-xl">
            <p className="text-xs uppercase tracking-widest text-white/65 mb-3">
              Dica Blackstore
            </p>

            <p className="text-sm text-white/70">
              Combine peças e monte um look completo para potencializar seu
              estilo.
            </p>
          </div>
        </div>

        {/* RESUMO */}
        <div
          className="
  border border-white/10 
  p-6 md:p-10 
  bg-black/40 
  backdrop-blur 
  rounded-2xl 
  h-fit 
  sticky top-24
"
        >
          <h2 className="uppercase tracking-widest text-xs mb-6">
            Resumo do pedido
          </h2>

          <div className="mb-6">
            <p className="text-[11px] uppercase tracking-widest text-white/65 mb-2">
              Cupom de desconto
            </p>

            <div className="flex gap-2">
              <input
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder="Digite seu cupom"
                aria-label="Cupom de desconto"
                className={`
          min-w-0 flex-1 px-4 py-3 text-sm rounded-md bg-black border transition
          ${
            appliedCouponCode
              ? "border-green-500 text-green-400"
              : "border-white/20 focus:border-[var(--gold)]"
          }
        `}
                disabled={!!appliedCouponCode}
              />

              {!appliedCouponCode ? (
                <button
                  onClick={handleApplyCoupon}
                  className="
            px-5 py-3 text-xs uppercase tracking-widest
            bg-[var(--gold)] text-black rounded-md
            hover:scale-105 active:scale-95 transition
          "
                >
                  {couponLoading ? "Validando..." : "Aplicar"}
                </button>
              ) : (
                <button
                  onClick={removeCoupon}
                  className="
            px-5 py-3 text-xs uppercase tracking-widest
            border border-white/20 rounded-md
            hover:border-red-400 hover:text-red-400 transition
          "
                >
                  Remover
                </button>
              )}
            </div>

            {appliedCouponCode && (
              <div className="mt-3 p-3 rounded-md border border-green-500/30 bg-green-500/10">
                <p className="text-green-400 text-sm">
                  Cupom <strong>{appliedCouponCode}</strong> aplicado
                </p>

                <p className="text-xs text-green-300 mt-1">
                  Você economizou {brl(discount())}
                </p>
              </div>
            )}
          </div>

          {/* CEP */}
          <div className="mb-6">
            <form
              className="flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void handleShipping();
              }}
            >
              <input
                id="cart-zip"
                value={zip}
                onChange={handleZipChange}
                inputMode="numeric"
                autoComplete="postal-code"
                aria-label="CEP para cálculo do frete"
                placeholder="Digite seu CEP"
                className="min-w-0 flex-1 bg-black border border-white/20 px-3 py-2 text-sm rounded-md"
              />
              <button
                type="submit"
                disabled={zipLoading}
                className="min-h-11 min-w-11 px-4 bg-white text-black text-xs rounded-md disabled:opacity-60"
              >
                {zipLoading ? "..." : "OK"}
              </button>
            </form>
          </div>

          {/* FRETE */}
          {shippingOptions.length > 0 && (
            <div className="mb-6 space-y-2">
              {shippingOptions.map((option) => (
                <button
                  key={option.method}
                  onClick={() => selectShipping(option.method)}
                  className={`w-full p-3 text-left text-xs border rounded-lg transition ${
                    selectedShipping?.method === option.method
                      ? "border-[var(--gold)] bg-white/5"
                      : "border-white/10 hover:border-white/30"
                  }`}
                >
                  {option.name} — {brl(option.price)}
                </button>
              ))}
            </div>
          )}

          {/* VALORES */}
          <div className="space-y-3 text-sm">
            <div className="flex justify-between text-white/70">
              <span>Subtotal</span>
              <span>{brl(subtotal())}</span>
            </div>

            {/* 🔥 DESCONTO */}
            {discount() > 0 && (
              <div className="flex justify-between text-green-400">
                <span>Desconto</span>
                <span>- {brl(discount())}</span>
              </div>
            )}

            <div className="flex justify-between text-white/70">
              <span>Frete</span>
              <span>{brl(shipping())}</span>
            </div>

            <div className="flex justify-between text-lg border-t border-white/10 pt-4">
              <span>Total</span>
              <span className="text-[var(--gold)] font-semibold">
                {brl(total())}
              </span>
            </div>
          </div>

          {/* PROVA */}
          <div className="mt-6 text-[11px] md:text-xs text-white/60 uppercase tracking-widest space-y-1">
            <p>✦ Compra segura</p>
            <p>✦ Frete calculado pelo CEP</p>
            <p>✦ PIX ou cartão via PagBank</p>
          </div>

          {/* CTA */}
          <button
            onClick={goToCheckout}
            className="
    block mt-8 py-4 text-center rounded-full 
    bg-[var(--gold)] text-black 
    text-xs tracking-[0.35em] uppercase 
    hover:scale-105 active:scale-[0.98]
    transition
  "
          >
            Finalizar compra segura
          </button>
        </div>
      </div>

      {/* 🔥 MOBILE FIXO */}
      <div className="fixed bottom-0 left-0 w-full bg-black/95 border-t border-white/10 p-4 flex items-center justify-between lg:hidden z-50">
        <div>
          <p className="text-[11px] uppercase text-white/65 tracking-widest">
            Total
          </p>
          <p className="text-[var(--gold)] font-semibold">
            {brl(total())}
          </p>
        </div>

        <button
          onClick={goToCheckout}
          className="
      px-6 py-3 
      bg-[var(--gold)] 
      text-black 
      text-[11px]
      uppercase 
      tracking-[0.35em] 
      rounded-full
    "
        >
          Finalizar
        </button>
      </div>
    </section>
  );
}
