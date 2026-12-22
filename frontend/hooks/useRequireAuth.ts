"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/store/auth";

/** Sessão ausente ou vencida em página da conta leva ao login e volta depois. */
export function useRequireAuth() {
  const router = useRouter();
  const ready = useAuth((state) => state.ready);
  const user = useAuth((state) => state.user);

  useEffect(() => {
    if (!ready || user) return;
    const here = `${window.location.pathname}${window.location.search}`;
    router.replace(`/login?reason=expired&redirect=${encodeURIComponent(here)}`);
  }, [ready, user, router]);

  return user;
}
