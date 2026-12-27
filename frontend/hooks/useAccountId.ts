"use client";

import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { useAuth } from "@/store/auth";

/**
 * Conta dona do que está na tela, ou nulo quando nada privado pode aparecer. Use o valor
 * como `key`: outra conta monta a área do zero.
 */
export function useAccountId() {
  const user = useRequireAuth();
  const loadSession = useAuth((state) => state.loadSession);
  const [away, setAway] = useState(false);

  useEffect(() => {
    // O navegador guarda a página inteira ao sair dela; o que é privado não vai junto.
    const leave = () => flushSync(() => setAway(true));
    const back = () => {
      loadSession();
      setAway(false);
    };
    // Outra aba pode ter trocado de conta enquanto esta estava parada.
    const check = () => {
      if (!document.hidden) loadSession();
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
      document.removeEventListener("visibilitychange", check);
    };
  }, [loadSession]);

  return away ? null : (user?.id ?? null);
}
