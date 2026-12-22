"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";

const STORAGE_KEY = "bs_campaign";
const CAMPAIGN_PARAM = /^(utm_[a-z_]+|gclid|gbraid|wbraid|fbclid|ttclid|msclkid)$/;

/**
 * Guarda os parâmetros da campanha de entrada nesta aba e os devolve ao endereço
 * depois de cada navegação interna, sem recarregar. Nada é enviado à API.
 */
export default function CampaignParams() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    const url = new URL(window.location.href);
    const incoming = [...url.searchParams].filter(([key]) => CAMPAIGN_PARAM.test(key));

    if (incoming.length > 0) {
      // Uma nova campanha substitui a anterior por inteiro.
      sessionStorage.setItem(STORAGE_KEY, new URLSearchParams(incoming).toString());
      return;
    }

    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (!saved) return;

    for (const [key, value] of new URLSearchParams(saved)) url.searchParams.append(key, value);
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, [pathname, search]);

  return null;
}
