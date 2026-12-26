"use client";

import Image from "next/image";
import Link from "next/link";
import { Heart, Menu, Search, ShoppingBag, User } from "lucide-react";
import { useCart } from "@/store/cart";
import { useAuth } from "@/store/auth";
import { useFavorites } from "@/store/favorites";
import { useUi } from "@/store/ui";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { STORE_IMAGES } from "@/lib/storeImages";

const ICON =
  "relative flex h-11 w-11 items-center justify-center rounded-full text-white/90 transition-colors hover:text-[var(--gold)]";

export default function Header() {
  const count = useCart((s) => s.count());
  const user = useAuth((s) => s.user);
  const favorites = useFavorites((s) => s.items.length);
  const openPanel = useUi((s) => s.open);
  const [scrolled, setScrolled] = useState(false);
  const pathname = usePathname();

  const navClass = (href: string) =>
    `relative inline-flex min-h-11 items-center border-b transition-colors hover:text-white ${
      pathname === href
        ? "border-[var(--gold)] text-[var(--gold)]"
        : "border-transparent text-white/80"
    }`;

  // Otimização de Performance: Scroll listener limpo e performático
  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          setScrolled(window.scrollY > 40);
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header
      className={`pt-safe fixed top-0 z-50 w-full transition-colors duration-300 ${
        scrolled
          ? "border-b border-white/10 bg-black/90 backdrop-blur-xl"
          : "bg-gradient-to-b from-black/90 via-black/55 to-transparent"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-1 px-2 md:h-20 md:gap-3 md:px-6">
        <button
          type="button"
          onClick={() => openPanel("menu")}
          aria-label="Abrir menu"
          aria-haspopup="dialog"
          className={`${ICON} md:hidden`}
        >
          <Menu size={20} />
        </button>

        <Link href="/" className="flex shrink-0 items-center py-2" aria-label="Blackstore Home">
          <Image
            src={STORE_IMAGES.logo}
            alt="Blackstore"
            width={130}
            height={44}
            // O logotipo aparece com 45 a 63 px de largura; não há por que baixar 256 px.
            sizes="64px"
            className="h-[30px] w-auto object-contain md:h-[42px]"
            priority
          />
        </Link>

        <nav
          aria-label="Navegação"
          className="ml-8 hidden items-center gap-8 text-xs font-medium uppercase tracking-[0.18em] md:flex"
        >
          <Link href="/" aria-current={pathname === "/" ? "page" : undefined} className={navClass("/")}>
            Home
          </Link>
          <Link
            href="/catalog"
            aria-current={pathname === "/catalog" ? "page" : undefined}
            className={navClass("/catalog")}
          >
            Catálogo
          </Link>
          <Link href="/catalog?filter=mais-vendidos" className="hidden min-h-11 items-center text-white/80 hover:text-white lg:inline-flex">
            Mais vendidos
          </Link>
        </nav>

        <div className="ml-auto flex items-center md:gap-1">
          <button
            type="button"
            onClick={() => openPanel("search")}
            aria-label="Abrir busca"
            aria-haspopup="dialog"
            className={ICON}
          >
            <Search size={19} />
          </button>

          <Link href="/favorites" aria-label={`Favoritos${favorites ? ` (${favorites})` : ""}`} className={`${ICON} max-[339px]:hidden`}>
            <Heart size={19} />
            {favorites > 0 && (
              <span aria-hidden="true" className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[var(--gold)]" />
            )}
          </Link>

          <Link href={user ? "/account" : "/login"} aria-label="Minha Conta" className={ICON}>
            <User size={19} />
          </Link>

          {/* Abre a sacola lateral; com Ctrl ou nova aba, ou já na compra, vai à página. */}
          <Link
            href="/cart"
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
              if (pathname === "/cart" || pathname === "/checkout") return;
              event.preventDefault();
              openPanel("cart");
            }}
            className={ICON}
          >
            <ShoppingBag size={19} />
            {/* O nome do link é o texto oculto mais a quantidade visível. */}
            <span className="sr-only">Carrinho de Compras </span>
            {count > 0 && (
              // A chave muda com a quantidade: o número dá um pulo a cada peça.
              <span key={count} className="bs-pop absolute right-0.5 top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--gold)] px-1 text-[11px] font-bold text-black">
                {count}
              </span>
            )}
          </Link>
        </div>
      </div>
    </header>
  );
}
