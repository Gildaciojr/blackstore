"use client";

import { useState, useSyncExternalStore } from "react";
import { browserRefuses, hasRefused, setRefused } from "@/lib/visitor";

const never = () => () => undefined;

/** Escolha de não ter as visitas contadas individualmente, na Política de Privacidade. */
export default function VisitPreference() {
  const mounted = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
  const saved = useSyncExternalStore(never, hasRefused, () => false);
  const byBrowser = useSyncExternalStore(never, browserRefuses, () => false);
  const [choice, setChoice] = useState<boolean | null>(null);
  const refused = choice ?? saved;

  return (
    <div className="mt-4 rounded-2xl border border-white/15 p-4">
      <p role="status">
        {byBrowser
          ? "Seu navegador pede para não ser acompanhado. Suas visitas não são contadas individualmente."
          : refused
            ? "Suas visitas não são contadas individualmente neste navegador."
            : "Suas visitas são contadas com um código aleatório neste navegador."}
      </p>
      {!byBrowser && (
        <button
          type="button"
          disabled={!mounted}
          onClick={() => {
            setRefused(!refused);
            setChoice(!refused);
          }}
          className="bs-btn bs-btn-secondary mt-3 !whitespace-normal"
        >
          {refused ? "Voltar a contar minhas visitas" : "Não contar minhas visitas individualmente"}
        </button>
      )}
    </div>
  );
}
