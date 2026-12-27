"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { ask } from "@/components/ui/feedback";

const question = (saving: boolean, where: string) =>
  ask(
    saving
      ? {
          title: "Sair durante a gravação?",
          description:
            "Sair não cancela o envio. O resultado não aparecerá nesta tela: confira depois.",
          confirmText: "Sair mesmo assim",
          cancelText: "Aguardar",
        }
      : {
          title: "Sair sem salvar?",
          description: `As alterações feitas ${where} ainda não foram salvas e serão perdidas.`,
          confirmText: "Descartar alterações",
          cancelText: "Continuar editando",
        },
  );

/**
 * Impede a perda de uma edição: links do painel, botão voltar, recarregar e fechar a aba
 * passam por uma confirmação enquanto houver algo por salvar.
 */
export function useUnsavedGuard(dirty: boolean, saving = false, where = "neste produto") {
  const router = useRouter();
  const state = useRef({ dirty, saving, barrier: false, leaving: false });

  useEffect(() => {
    state.current.dirty = dirty;
    state.current.saving = saving;
    // Uma entrada a mais no histórico permite perguntar antes de o voltar sair da tela.
    if (dirty && !state.current.barrier) {
      state.current.barrier = true;
      window.history.pushState(window.history.state, "", window.location.href);
    }
  }, [dirty, saving]);

  useEffect(() => {
    const current = state.current;

    function beforeUnload(event: BeforeUnloadEvent) {
      if (current.dirty && !current.leaving) event.preventDefault();
    }

    function onClick(event: MouseEvent) {
      if (!current.dirty || current.leaving || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || link.target === "_blank") return;
      if (link.origin !== window.location.origin || link.getAttribute("href")?.startsWith("#")) return;
      event.preventDefault();
      event.stopPropagation();
      const target = `${link.pathname}${link.search}`;
      void question(current.saving, where).then((leave) => {
        if (!leave) return;
        current.leaving = true;
        router.push(target);
      });
    }

    function onPop() {
      if (!current.barrier || current.leaving) return;
      if (!current.dirty) {
        // Já foi salvo: a entrada extra não deve custar um segundo toque em voltar.
        current.leaving = true;
        window.history.back();
        return;
      }
      window.history.pushState(window.history.state, "", window.location.href);
      void question(current.saving, where).then((leave) => {
        if (!leave) return;
        current.leaving = true;
        window.history.go(-2);
      });
    }

    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
    };
  }, [router, where]);
}
