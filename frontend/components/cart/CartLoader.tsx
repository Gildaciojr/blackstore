"use client";

import { useEffect, useRef } from "react";

import { useAuth } from "@/store/auth";
import { useCart } from "@/store/cart";
import { useCommerce } from "@/store/commerce";

export default function CartLoader() {
  const loadCart = useCart((state) => state.loadCart);

  const customerId = useAuth((state) => state.user?.id ?? null);

  const reset = useCart((state) => state.reset);
  const previous = useRef<string | null>(null);
  const loadCommerce = useCommerce((state) => state.load);

  useEffect(() => {
    // Depois da primeira pintura: as regras não podem atrasar a tela.
    const load = () => void loadCommerce();
    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(load, { timeout: 2000 });
      return () => window.cancelIdleCallback(handle);
    }
    const timer = setTimeout(load, 200);
    return () => clearTimeout(timer);
  }, [loadCommerce]);

  useEffect(() => {
    // Ao sair da conta, cupom e frete daquela sessão não ficam na tela.
    if (previous.current && previous.current !== customerId) reset();
    previous.current = customerId;
    void loadCart();
  }, [loadCart, reset, customerId]);

  const loadSession = useAuth((state) => state.loadSession);

  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key === "bs_token" || event.key === "bs_customer") loadSession();
      else if (event.key === "bs_guest_cart") void loadCart();
    }

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [loadCart, loadSession]);

  return null;
}
