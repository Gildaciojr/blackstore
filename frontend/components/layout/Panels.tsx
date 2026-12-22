"use client";

import dynamic from "next/dynamic";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useUi } from "@/store/ui";
import { useAuth } from "@/store/auth";
import { favoritesKey, useFavorites } from "@/store/favorites";

// Cada painel só é baixado quando aberto pela primeira vez.
const CartDrawer = dynamic(() => import("@/components/cart/CartDrawer"), { ssr: false });
const SearchDialog = dynamic(() => import("@/components/search/SearchDialog"), { ssr: false });
const MobileMenu = dynamic(() => import("@/components/layout/MobileMenu"), { ssr: false });

export default function Panels() {
  const panel = useUi((state) => state.panel);
  const close = useUi((state) => state.close);
  const pathname = usePathname();
  const customerId = useAuth((state) => state.user?.id ?? null);
  const ready = useAuth((state) => state.ready);
  const loadFavorites = useFavorites((state) => state.load);

  // Mudar de página fecha o painel.
  useEffect(() => {
    close();
  }, [pathname, close]);

  useEffect(() => {
    if (!ready) return;
    loadFavorites(customerId);

    function handleStorage(event: StorageEvent) {
      if (event.key === favoritesKey(customerId)) loadFavorites(customerId);
    }

    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, [ready, customerId, loadFavorites]);

  if (panel === "cart") return <CartDrawer onClose={close} />;
  if (panel === "search") return <SearchDialog onClose={close} />;
  if (panel === "menu") return <MobileMenu onClose={close} />;
  return null;
}
