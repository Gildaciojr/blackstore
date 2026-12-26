import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

/** Mesma fonte editorial da loja, servida pelo próprio painel. */
const display = localFont({
  src: "./fonts/cormorant-garamond-latin-500-normal.woff2",
  weight: "500",
  variable: "--font-cormorant",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Painel BLACKSTORE",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0b0c",
};

/** Antes da primeira pintura, para o menu não abrir e fechar a cada visita. */
const SIDEBAR_SCRIPT = `try{var s=localStorage.getItem("bs_sidebar");document.documentElement.dataset.sidebar=s||(innerWidth<1280?"collapsed":"expanded")}catch(e){}`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" className={display.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SIDEBAR_SCRIPT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
