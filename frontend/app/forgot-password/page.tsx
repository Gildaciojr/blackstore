"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import EmailRecovery from "@/components/auth/EmailRecovery";
import SavedCodeRecovery from "@/components/auth/SavedCodeRecovery";
import { apiFetch } from "@/lib/api";
import { whatsappLink } from "@/lib/whatsapp";

type Availability = { enabled: boolean; resendSeconds: number };

export default function ForgotPasswordPage() {
  /** `null` enquanto a API não respondeu se o envio por e-mail está ligado. */
  const [email, setEmail] = useState<Availability | null>(null);
  const [savedCode, setSavedCode] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<Availability>("/auth/recovery/email")
      .then((found) => active && setEmail(found))
      // API antiga ou fora do ar: fica disponível o código salvo.
      .catch(() => active && setEmail({ enabled: false, resendSeconds: 60 }));
    return () => {
      active = false;
    };
  }, []);

  return (
    // O recuo extra cobre a área do recorte da tela, que aumenta a altura do cabeçalho.
    <section className="mx-auto min-h-[70vh] w-full max-w-md px-4 pb-10 pt-[calc(1.5rem+env(safe-area-inset-top))] md:pb-16 md:pt-[calc(3rem+env(safe-area-inset-top))]">
      <Link href="/login" className="inline-flex min-h-11 items-center text-sm text-white/65 hover:text-[var(--gold)]">
        ← Voltar ao login
      </Link>
      <h1 className="mt-2 text-3xl bs-title">Recuperar senha</h1>

      {email === null ? (
        <p role="status" className="mt-6 text-sm text-white/65">
          Carregando...
        </p>
      ) : email.enabled ? (
        <>
          <EmailRecovery resendSeconds={email.resendSeconds} />
          <button
            type="button"
            onClick={() => setSavedCode((current) => !current)}
            aria-expanded={savedCode}
            className="mt-4 inline-flex min-h-11 items-center text-sm text-white/70 underline underline-offset-4 hover:text-[var(--gold)]"
          >
            Já tenho um código de recuperação salvo
          </button>
          {savedCode && <SavedCodeRecovery standalone={false} />}
        </>
      ) : (
        <SavedCodeRecovery standalone />
      )}

      <div className="mt-6 rounded-2xl border border-white/10 p-5">
        <h2 className="text-base">{email?.enabled ? "Precisa de ajuda?" : "Não tenho um código"}</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/70">
          Fale com a loja. Por segurança, um novo acesso só é liberado quando é possível comprovar
          que a conta é sua: nome, CPF, telefone ou número de pedido não bastam. Nunca envie sua
          senha nem códigos.
        </p>
        <a
          href={whatsappLink("Olá! Preciso de ajuda para acessar minha conta na Blackstore.")}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex min-h-12 items-center justify-center rounded-full border border-white/20 px-6 text-xs uppercase tracking-[0.2em] hover:border-[var(--gold)]"
        >
          Falar no WhatsApp
        </a>
      </div>
    </section>
  );
}
