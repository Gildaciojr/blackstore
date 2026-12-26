"use client";

import Image from "next/image";
import Link from "next/link";
import { ClipboardList, Menu, Shirt } from "lucide-react";

/** Barra superior do celular e do tablet, com os dois destinos mais usados. */
export default function AdminHeader({ onMenu }: { onMenu: () => void }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-1 border-b border-[var(--line)] bg-[var(--bg)] px-2 lg:hidden">
      <button type="button" onClick={onMenu} aria-label="Abrir menu" className="icon-btn">
        <Menu size={21} aria-hidden />
      </button>
      <Link href="/dashboard" aria-label="Visão geral" className="mx-auto flex h-11 items-center">
        <Image src="/logo-saray.png" alt="BLACKSTORE" width={51} height={36} loading="eager" />
      </Link>
      <Link href="/dashboard/orders" aria-label="Pedidos" className="icon-btn">
        <ClipboardList size={20} aria-hidden strokeWidth={1.75} />
      </Link>
      <Link href="/dashboard/products" aria-label="Produtos" className="icon-btn">
        <Shirt size={20} aria-hidden strokeWidth={1.75} />
      </Link>
    </header>
  );
}
