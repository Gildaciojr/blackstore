"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

const dismissedKey = (customerId: string) => `bs_recovery_reminder:${customerId}`;

function wasDismissed(customerId: string) {
  try {
    return localStorage.getItem(dismissedKey(customerId)) === "1";
  } catch {
    return false;
  }
}

/** Sugestão discreta para quem ainda não tem código; nunca bloqueia nada. */
export default function RecoveryReminder({ customerId }: { customerId: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    let active = true;
    if (wasDismissed(customerId)) return;
    apiFetch<{ createdAt: string | null }>("/auth/recovery-code")
      .then((status) => {
        if (active && status?.createdAt === null) setVisible(true);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [customerId]);

  if (!visible) return null;

  return (
    <aside
      aria-label="Código de recuperação"
      className="relative z-10 mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl border border-[var(--gold)]/30 bg-[var(--gold)]/5 px-5 py-3"
    >
      <p className="text-sm text-white/80">
        Gere e guarde seu código de recuperação. Sem ele, não é possível redefinir uma senha
        esquecida.
      </p>
      <span className="flex gap-4">
        <Link
          href="/account/profile#recovery-code"
          prefetch={false}
          className="inline-flex min-h-11 items-center text-sm text-[var(--gold)] underline underline-offset-4"
        >
          Gerar código
        </Link>
        <button
          type="button"
          onClick={() => {
            setVisible(false);
            try {
              localStorage.setItem(dismissedKey(customerId), "1");
            } catch {
              // Sem armazenamento, o lembrete volta na próxima visita.
            }
          }}
          className="min-h-11 text-sm text-white/65"
        >
          Agora não
        </button>
      </span>
    </aside>
  );
}
