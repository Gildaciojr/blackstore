import type { Metadata, Viewport } from "next";
import "./globals.css";
import localFont from "next/font/local";

import AppShell from "@/components/layout/AppShell";
import { STORAGE_FALLBACK_SCRIPT } from "@/lib/storageFallback";
import { pageMetadata, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";

// Arquivo no próprio repositório: o build não depende de baixar a fonte.
const display = localFont({
  src: "./fonts/cormorant-garamond-latin-500-normal.woff2",
  weight: "500",
  display: "swap",
  variable: "--font-display",
});

const home = pageMetadata("Moda Fitness Premium", SITE_DESCRIPTION);

export const metadata: Metadata = {
  ...home,
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Moda Fitness Premium`,
    template: `%s | ${SITE_NAME}`,
  },
};

// "cover" permite respeitar as áreas seguras do iPhone com env(safe-area-inset-*).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0b0d",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={`scroll-smooth ${display.variable}`}>
      <body className="text-white antialiased selection:bg-[var(--gold)] selection:text-black min-h-screen flex flex-col">
        {/* Primeiro elemento do corpo: executa antes de qualquer código da loja. */}
        <script dangerouslySetInnerHTML={{ __html: STORAGE_FALLBACK_SCRIPT }} />
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
