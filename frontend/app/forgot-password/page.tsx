"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { whatsappLink } from "@/lib/whatsapp";
import { errorMessage } from "@/store/toast";

const inputClass =
  "w-full rounded-xl border border-white/15 bg-black/60 px-4 py-3 text-base outline-none focus:border-[var(--gold)]";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!email.trim() || !code.trim()) {
      setError("Informe o e-mail e o código de recuperação.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { token } = await apiFetch<{ token: string }>("/auth/recovery/redeem", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), code: code.trim() }),
      });
      // O token segue no fragmento: não é enviado a servidores nem fica em logs de acesso.
      router.push(`/reset-password#token=${token}`);
    } catch (failure) {
      setError(errorMessage(failure, "Não foi possível verificar o código."));
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto min-h-[70vh] w-full max-w-md px-4 py-10 md:py-16">
      <Link href="/login" className="inline-flex min-h-11 items-center text-sm text-white/65 hover:text-[var(--gold)]">
        ← Voltar ao login
      </Link>
      <h1 className="mt-2 text-3xl bs-title">Recuperar senha</h1>
      <p className="mt-3 text-sm leading-relaxed text-white/70">
        Use o código de recuperação que você gerou em Minha conta.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
        <div>
          <label htmlFor="forgot-email" className="mb-2 block text-xs uppercase tracking-widest text-white/65">
            E-mail
          </label>
          <input
            id="forgot-email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="forgot-code" className="mb-2 block text-xs uppercase tracking-widest text-white/65">
            Código de recuperação
          </label>
          <input
            id="forgot-code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className={`${inputClass} font-mono`}
          />
        </div>
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="min-h-12 w-full rounded-full bg-[var(--gold)] px-6 text-xs font-bold uppercase tracking-[0.2em] text-black disabled:opacity-60"
        >
          {busy ? "Verificando..." : "Continuar"}
        </button>
      </form>

      <div className="mt-6 rounded-2xl border border-white/10 p-5">
        <h2 className="text-base">Não tenho um código</h2>
        <p className="mt-2 text-sm leading-relaxed text-white/70">
          Fale com a loja. Por segurança, um novo acesso só é liberado quando é possível comprovar
          que a conta é sua: nome, CPF, telefone ou número de pedido não bastam. Nunca envie sua
          senha.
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
