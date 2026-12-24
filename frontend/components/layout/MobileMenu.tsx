"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import Modal from "@/components/ui/Modal";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/store/auth";
import { STORE_WHATSAPP_URL } from "@/lib/whatsapp";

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

  return (
    <Modal title="Menu" variant="left" onClose={onClose}>
      <nav aria-label="Menu principal" className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-6">
        <ul>
          {link("/", "Início", true)}
          {link("/catalog", "Catálogo", true)}
          {link("/catalog?filter=mais-vendidos", "Mais vendidos", true)}
          {link("/catalog?ordem=novidades", "Novidades", true)}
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
