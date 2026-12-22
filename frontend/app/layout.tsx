import type { Metadata, Viewport } from "next";
import "./globals.css";

import AppShell from "@/components/layout/AppShell";
import { pageMetadata, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/seo";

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
    <html lang="pt-BR" className="scroll-smooth">
      <body className="text-white antialiased selection:bg-[var(--gold)] selection:text-black min-h-screen flex flex-col">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
