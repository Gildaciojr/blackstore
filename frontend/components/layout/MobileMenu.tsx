"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/store/auth";
import { STORE_WHATSAPP_URL } from "@/lib/whatsapp";
import { COLLECTIONS, collectionHref } from "@/lib/collections";

type Category = { id: string; name: string; slug: string };

const isCategory = (value: unknown): value is Category => {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.name === "string" && typeof item.slug === "string";
};

export default function MobileMenu({ onClose }: { onClose: () => void }) {
  const user = useAuth((state) => state.user);
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    let active = true;
    apiFetch<unknown>("/categories")
      .then((data) => {
        if (active && Array.isArray(data)) setCategories(data.filter(isCategory));
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const link = (href: string, label: string, strong = false) => (
    <li key={href}>
      <Link
        href={href}
        onClick={onClose}
        className={`flex min-h-12 items-center border-b border-white/5 ${strong ? "text-lg text-white" : "text-sm text-white/80"} hover:text-[var(--gold)]`}
      >
        {label}
      </Link>
    </li>
  );

  // O menu só existe no navegador e é montado a cada abertura.
  const inCatalog = window.location.pathname === "/catalog";
  const current = inCatalog ? new URLSearchParams(window.location.search).get("colecao") : null;

  function openCollection(event: React.MouseEvent, href: string) {
    onClose();
    if (!inCatalog || event.metaKey || event.ctrlKey || event.shiftKey) return;
    // Já no catálogo, os produtos estão carregados: troca só o filtro, sem nova consulta.
    event.preventDefault();
    if (href !== `${window.location.pathname}${window.location.search}`) {
      window.history.pushState(null, "", href);
    }
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  return (
    <Modal title="Menu" variant="left" onClose={onClose}>
      <nav aria-label="Menu principal" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">
        <ul>
          {link("/", "Início", true)}
          {link("/catalog", "Catálogo", true)}
          {link("/catalog?filter=mais-vendidos", "Mais vendidos", true)}
          {link("/catalog?ordem=novidades", "Novidades", true)}
        </ul>
        <p className="mt-6 text-[11px] uppercase tracking-[0.18em] text-[var(--gold)]">Coleções</p>
        <ul>
          {COLLECTIONS.map(({ slug, name }) => (
            <li key={slug}>
              <Link
                href={collectionHref(slug)}
                aria-current={current === slug ? "true" : undefined}
                onClick={(event) => openCollection(event, collectionHref(slug))}
                className={`flex min-h-12 items-center border-b border-white/5 text-lg hover:text-[var(--gold)] ${
                  current === slug ? "text-[var(--gold)]" : "text-white"
                }`}
              >
                {name}
              </Link>
            </li>
          ))}
        </ul>
        {categories.length > 0 && (
          <>
            <p className="mt-6 text-[11px] uppercase tracking-[0.18em] text-[var(--gold)]">Categorias</p>
            <ul>{categories.map((item) => link(`/catalog?categoria=${item.slug}`, item.name))}</ul>
          </>
        )}
        <p className="mt-6 text-[11px] uppercase tracking-[0.18em] text-[var(--gold)]">Sua conta</p>
        <ul>
          {link(user ? "/account" : "/login", user ? "Minha conta" : "Entrar ou criar conta")}
          {user && link("/account/orders", "Meus pedidos")}
          {link("/favorites", "Favoritos")}
          {link("/cart", "Sacola")}
        </ul>
        <a
          href={STORE_WHATSAPP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="bs-btn bs-btn-secondary mt-6 w-full"
        >
          Atendimento no WhatsApp
        </a>
      </nav>
    </Modal>
  );
}
