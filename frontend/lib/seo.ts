import type { Metadata } from "next";

export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://blackstore.cloud";
export const SITE_NAME = "Blackstore";
export const SITE_DESCRIPTION =
  "Moda fitness e vestidos com estética premium para mulheres que valorizam presença e autenticidade.";
export const SHARE_IMAGE = "/images/hero.jpg";

/** Dados de compartilhamento de uma página; `canonical` e `og:url` seguem a rota. */
export function pageMetadata(title: string, description = SITE_DESCRIPTION): Metadata {
  return {
    title,
    description,
    alternates: { canonical: "./" },
    openGraph: {
      title: `${title} | ${SITE_NAME}`,
      description,
      url: "./",
      siteName: SITE_NAME,
      locale: "pt_BR",
      type: "website",
      images: [SHARE_IMAGE],
    },
  };
}

/** Páginas pessoais não entram na busca. */
export function privateMetadata(title: string): Metadata {
  return { title, robots: { index: false, follow: false } };
}
