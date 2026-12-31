"use client";

import { usePathname } from "next/navigation";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import Panels from "@/components/layout/Panels";

import GlowCursor from "@/components/ui/GlowCursor";
import CartLoader from "@/components/cart/CartLoader";
import AuthLoader from "@/components/auth/AuthLoader";
import Toaster from "@/components/feedback/Toaster";
import WhatsAppFloat from "@/components/commerce/WhatsAppFloat";

import Script from "next/script";
import { Suspense } from "react";
import CampaignParams from "@/components/analytics/CampaignParams";
import VisitCounter from "@/components/analytics/VisitCounter";
import { MotionConfig } from "framer-motion";

export default function AppShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // 🔥 CORREÇÃO 1: Remove o padding superior (pt-24) APENAS na Home.
  // Isso faz com que a Hero imagem comece colada no topo (atrás do header transparente).
  const isHome = pathname === "/";

  return (
    <>
      {/* ✅ SCRIPT OFICIAL PAGBANK (SDK v4) */}
      <Script
        src="https://assets.pagseguro.com.br/checkout-sdk-js/rc/dist/browser/pagseguro.min.js"
        strategy="afterInteractive"
      />

      <MotionConfig reducedMotion="user">
      <AuthLoader />
      <CartLoader />
      <Suspense fallback={null}>
        <CampaignParams />
      </Suspense>
      <VisitCounter />

      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-full focus:bg-[var(--gold)] focus:px-5 focus:py-3 focus:text-sm focus:text-black"
      >
        Pular para o conteúdo
      </a>

      <div className="motion-reduce:hidden">
        <GlowCursor />
      </div>
      <Header />

      {/* 🔥 CORREÇÃO: Aplica o padding flexivelmente */}
      {/* A altura mínima mantém o rodapé fora da primeira tela enquanto os dados chegam. */}
      <main
        id="conteudo"
        tabIndex={-1}
        className={`flex-1 flex flex-col min-h-svh ${isHome ? "pt-0" : "pt-20 md:pt-24"}`}
      >
        {children}
      </main>

      <Footer />
      <Panels />
      <WhatsAppFloat />
      <Toaster />
      </MotionConfig>
    </>
  );
}
