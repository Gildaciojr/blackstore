"use client";

import { Suspense, useSyncExternalStore } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ExternalLink, LogOut, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { useModal } from "@/components/ui/modal";
import { useAuth } from "@/store/auth";
import { currentHref, NAVIGATION } from "./navigation";

const STORE_URL = process.env.NEXT_PUBLIC_STORE_URL || "https://blackstore.cloud";
const EVENT = "bs-sidebar";

const isCollapsed = () => document.documentElement.dataset.sidebar === "collapsed";

function subscribe(listener: () => void) {
  window.addEventListener(EVENT, listener);
  return () => window.removeEventListener(EVENT, listener);
}

function toggleSidebar() {
  const next = isCollapsed() ? "expanded" : "collapsed";
  document.documentElement.dataset.sidebar = next;
  try {
    localStorage.setItem("bs_sidebar", next);
  } catch {
    // Sem armazenamento, a escolha vale só para esta visita.
  }
  window.dispatchEvent(new Event(EVENT));
}

function NavList({ current, onNavigate }: { current?: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Módulos do painel" className="flex-1 overflow-y-auto overscroll-contain px-3 py-3">
      {NAVIGATION.map((group) => (
        <div key={group.title ?? "inicio"} className="mb-3">
          {group.title && (
            <p className="side-label px-3 pb-1 text-xs font-medium text-white/50">{group.title}</p>
          )}
          <ul className="space-y-0.5">
            {group.items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  onClick={onNavigate}
                  title={label}
                  aria-label={label}
                  aria-current={current === href ? "page" : undefined}
                  className="nav-item side-center"
                >
                  <Icon size={18} aria-hidden strokeWidth={1.75} className="shrink-0" />
                  <span className="side-label truncate">{label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function CurrentNavList({ onNavigate }: { onNavigate?: () => void }) {
  const search = useSearchParams().toString();
  return <NavList current={currentHref(usePathname(), search ? `?${search}` : "")} onNavigate={onNavigate} />;
}

/** O endereço com filtros só é conhecido no navegador; até lá vale o caminho. */
function Navigation({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <Suspense fallback={<NavList current={currentHref(pathname, "")} />}>
      <CurrentNavList onNavigate={onNavigate} />
    </Suspense>
  );
}

function Footer() {
  const logout = useAuth((s) => s.logout);
  return (
    <div className="side-foot safe-bottom flex gap-1 border-t border-[var(--line)] px-3 pt-3">
      <a
        href={STORE_URL}
        target="_blank"
        rel="noopener noreferrer"
        title="Abrir a loja"
        aria-label="Abrir a loja em outra aba"
        className="nav-item side-center flex-1"
      >
        <ExternalLink size={18} aria-hidden strokeWidth={1.75} className="shrink-0" />
        <span className="side-label">Abrir a loja</span>
      </a>
      <button
        type="button"
        onClick={logout}
        title="Sair"
        aria-label="Sair do painel"
        className="nav-item side-center"
      >
        <LogOut size={18} aria-hidden strokeWidth={1.75} className="shrink-0" />
        <span className="side-label">Sair</span>
      </button>
    </div>
  );
}

export default function AdminSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const collapsed = useSyncExternalStore(subscribe, isCollapsed, () => false);
  const drawer = useModal<HTMLElement>(open, onClose);

  return (
    <>
      {/* COMPUTADOR E NOTEBOOK */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[var(--side)] flex-col border-r border-[var(--line)] bg-[var(--bg-2)] lg:flex">
        <div className="side-center flex h-16 items-center gap-2 border-b border-[var(--line)] px-4">
          <Link href="/dashboard" className="side-label flex min-w-0 flex-1 items-center" aria-label="Visão geral">
            <Image src="/logo-saray.png" alt="BLACKSTORE" width={57} height={40} loading="eager" />
          </Link>
          <button
            type="button"
            onClick={toggleSidebar}
            aria-expanded={!collapsed}
            aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            title={collapsed ? "Expandir menu" : "Recolher menu"}
            className="icon-btn"
          >
            {collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
          </button>
        </div>
        <Navigation />
        <Footer />
      </aside>

      {/* CELULAR E TABLET */}
      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/70 lg:hidden"
          onMouseDown={(event) => event.target === event.currentTarget && onClose()}
        >
          <aside
            ref={drawer}
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            tabIndex={-1}
            className="bs-in flex h-dvh w-[min(20rem,86vw)] flex-col border-r border-[var(--line)] bg-[var(--bg-2)] outline-none"
          >
            <div className="flex h-16 shrink-0 items-center justify-between border-b border-[var(--line)] pl-5 pr-2">
              <Image src="/logo-saray.png" alt="BLACKSTORE" width={57} height={40} />
              <button type="button" onClick={onClose} aria-label="Fechar menu" className="icon-btn">
                <X size={20} aria-hidden />
              </button>
            </div>
            <Navigation onNavigate={onClose} />
            <Footer />
          </aside>
        </div>
      )}
    </>
  );
}
