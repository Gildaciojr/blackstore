"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { NO_FAILURES, PhotoRecovery } from "@/lib/photoRecovery";

/** Situação das fotos que falharam, com nova tentativa ao voltar a rede, a aba ou a página. */
export function usePhotoRecovery() {
  const [recovery] = useState(() => new PhotoRecovery());
  const health = useSyncExternalStore(recovery.subscribe, recovery.snapshot, () => NO_FAILURES);

  useEffect(() => {
    const back = () => {
      if (!document.hidden) recovery.wake();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("pageshow", back);
    window.addEventListener("online", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("pageshow", back);
      window.removeEventListener("online", back);
    };
  }, [recovery]);

  return { recovery, health };
}
