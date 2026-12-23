"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import { copyText } from "@/lib/clipboard";
import { errorMessage } from "@/store/toast";

export default function RecoveryCode() {
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    apiFetch<{ createdAt: string | null }>("/auth/recovery-code")
      .then((status) => setCreatedAt(status.createdAt))
      .catch(() => undefined);
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || !password) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const result = await apiFetch<{ code: string; createdAt: string }>("/auth/recovery-code", {
        method: "POST",
        body: JSON.stringify({ currentPassword: password }),
      });
      setCode(result.code);
      setCreatedAt(result.createdAt);
      setPassword("");
    } catch (failure) {
      setError(errorMessage(failure, "Não foi possível gerar o código."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="recovery-code"
      aria-labelledby="recovery-code-title"
      className="mt-12 scroll-mt-28 border-t border-white/10 pt-8"
    >
      <h2 id="recovery-code-title" className="text-xl font-light">
        Código de recuperação
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-white/70">
        Se você esquecer a senha, este código é o que comprova que a conta é sua. Guarde-o fora da
        loja. Ele vale até a senha ser redefinida com ele. Gerar um novo cancela o anterior e os
        links já emitidos.
      </p>
      <p className="mt-2 text-sm text-white/80">
        {createdAt
          ? `Código ativo, gerado em ${new Date(createdAt).toLocaleDateString("pt-BR")}.`
          : "Você ainda não tem um código ativo."}
      </p>

      {code && (
        <div className="mt-4 rounded-2xl border border-[var(--gold)]/50 bg-[var(--gold)]/10 p-4">
          <p className="text-xs text-white/80">Anote agora: ele não será mostrado de novo.</p>
          <p data-testid="recovery-code" className="mt-2 break-all font-mono text-base text-[var(--gold)]">
            {code}
          </p>
          <button
            type="button"
            onClick={async () =>
              setMessage((await copyText(code)) ? "Código copiado." : "Selecione o código e copie.")
            }
            className="mt-3 min-h-11 rounded-full border border-white/20 px-5 text-xs uppercase tracking-widest"
          >
            Copiar código
          </button>
          {message && (
            <p role="status" className="mt-2 text-xs text-white/80">
              {message}
            </p>
          )}
        </div>
      )}

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <label htmlFor="recovery-password" className="block text-xs uppercase tracking-widest text-white/65">
          Senha atual
        </label>
        <input
          id="recovery-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="w-full rounded-xl border border-white/15 bg-black/60 px-4 py-3 text-base outline-none focus:border-[var(--gold)]"
        />
        {error && (
          <p role="alert" className="text-sm text-red-400">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy || !password}
          className="min-h-12 w-full rounded-full border border-[var(--gold)]/60 px-6 text-xs font-semibold uppercase tracking-[0.2em] text-[var(--gold)] disabled:opacity-50"
        >
          {busy ? "Gerando..." : createdAt ? "Gerar novo código" : "Gerar código"}
        </button>
      </form>
    </section>
  );
}
