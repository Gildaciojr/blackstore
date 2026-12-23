"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { PASSWORD_TOO_LONG, passwordTooLong } from "@/lib/password";
import { useAuth } from "@/store/auth";
import { errorMessage } from "@/store/toast";

const inputClass =
  "w-full rounded-xl border border-white/15 bg-black/60 px-4 py-3 text-base outline-none focus:border-[var(--gold)]";

export default function ResetPasswordPage() {
  const logout = useAuth((state) => state.logout);
  /** `undefined` enquanto o endereço ainda não foi lido. */
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const read = () => {
      const found = new URLSearchParams(window.location.hash.slice(1)).get("token");
      if (!found) return false;
      // Sai da barra de endereço e do histórico assim que é lido.
      window.history.replaceState(window.history.state, "", window.location.pathname);
      setToken(found);
      setDone(false);
      setError(null);
      return true;
    };
    queueMicrotask(() => {
      if (!read()) setToken((current) => current ?? null);
    });
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || !token) return;
    if (password.length < 6) {
      setError("A senha precisa de pelo menos 6 caracteres.");
      return;
    }
    if (passwordTooLong(password)) {
      setError(PASSWORD_TOO_LONG);
      return;
    }
    if (password !== confirmation) {
      setError("As senhas não são iguais.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch("/auth/recovery/reset", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      // A API já recusa as sessões antigas; aqui o navegador também as esquece.
      logout();
      setDone(true);
    } catch (failure) {
      setError(errorMessage(failure, "Não foi possível alterar a senha."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto min-h-[70vh] w-full max-w-md px-4 pb-10 pt-[calc(2.5rem+env(safe-area-inset-top))] md:pb-16 md:pt-[calc(4rem+env(safe-area-inset-top))]">
      <h1 className="text-3xl bs-title">Nova senha</h1>

      {done ? (
        <div role="status" className="mt-6 rounded-2xl border border-emerald-400/30 p-5">
          <p className="text-sm leading-relaxed">
            Senha alterada. Os acessos anteriores foram encerrados.
          </p>
          <Link
            href="/login"
            className="mt-4 flex min-h-12 items-center justify-center rounded-full bg-[var(--gold)] px-6 text-xs font-bold uppercase tracking-[0.2em] text-black"
          >
            Entrar
          </Link>
          <p className="mt-4 text-xs leading-relaxed text-white/65">
            Depois de entrar, gere um novo código de recuperação em Minha conta, em Meus dados.
          </p>
        </div>
      ) : token === null ? (
        <div className="mt-6">
          <p role="alert" className="text-sm text-white/80">
            Link inválido ou incompleto.
          </p>
          <Link href="/forgot-password" className="mt-3 inline-flex min-h-11 items-center text-sm text-[var(--gold)] underline">
            Recuperar senha
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <p className="text-sm text-white/70">Este acesso vale por 15 minutos e uma única vez.</p>
          <div>
            <label htmlFor="new-password" className="mb-2 block text-xs uppercase tracking-widest text-white/65">
              Nova senha
            </label>
            <input
              id="new-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label htmlFor="confirm-password" className="mb-2 block text-xs uppercase tracking-widest text-white/65">
              Repita a nova senha
            </label>
            <input
              id="confirm-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              className={inputClass}
            />
          </div>
          <label className="flex min-h-11 items-center gap-2 text-xs text-white/70">
            <input type="checkbox" checked={show} onChange={(event) => setShow(event.target.checked)} className="h-4 w-4 accent-[var(--gold)]" />
            Mostrar senhas
          </label>
          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !token}
            className="min-h-12 w-full rounded-full bg-[var(--gold)] px-6 text-xs font-bold uppercase tracking-[0.2em] text-black disabled:opacity-60"
          >
            {busy ? "Salvando..." : "Salvar nova senha"}
          </button>
        </form>
      )}
    </section>
  );
}
