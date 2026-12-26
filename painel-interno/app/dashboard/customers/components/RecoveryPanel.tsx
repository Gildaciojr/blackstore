"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";

type Status = {
  hasRecoveryCode: boolean;
  history: { id: string; actor: string; action: string; createdAt: string }[];
};

const ACTIONS: Record<string, string> = {
  "password-reset-issued": "Link emitido",
  "password-reset-refused": "Pedido recusado: código inválido",
};

const STORE_URL = process.env.NEXT_PUBLIC_STORE_URL || "https://blackstore.cloud";

export default function RecoveryPanel({ customerId }: { customerId: string }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [code, setCode] = useState("");
  const [link, setLink] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setStatus(await apiFetch<Status>(`/admin/customers/${customerId}/recovery`));
    } catch {
      setError("Não foi possível consultar a recuperação desta conta.");
    }
  }, [customerId]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    setLink(null);
    try {
      const issued = await apiFetch<{ token: string }>(
        `/admin/customers/${customerId}/password-reset`,
        { method: "POST", body: JSON.stringify({ recoveryCode: code.trim() }) },
      );
      setLink(`${STORE_URL}/reset-password#token=${issued.token}`);
      setCode("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível emitir o link.");
    } finally {
      setBusy(false);
      await load();
    }
  }

  return (
    <div className="card p-4 sm:p-5">
      <h3 className="section-title mb-2">Recuperação de acesso</h3>
      <p className="mb-4 text-sm text-[var(--muted)]">
        O link só é emitido com o código de recuperação que o cliente gerou. Nome, CPF, telefone,
        e-mail ou número de pedido não comprovam identidade. Envie o link somente pelo canal em que
        o código foi recebido e nunca peça a senha.
      </p>

      {status && !status.hasRecoveryCode && !link && (
        <p className="text-sm text-amber-300">
          Esta conta não tem código de recuperação ativo: o link não pode ser emitido.
        </p>
      )}

      {status?.hasRecoveryCode && (
        <form onSubmit={handleSubmit} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="flex-1 text-sm">
            Código informado pelo cliente
            <input
              value={code}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setCode(event.target.value)}
              className="input mt-1.5 font-mono"
            />
          </label>
          <button type="submit" disabled={busy || !code.trim()} className="btn">
            {busy ? "Verificando..." : "Emitir link"}
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="mt-3 text-sm text-red-400">
          {error}
        </p>
      )}

      {link && (
        <div className="mt-4 rounded-lg border border-[var(--gold)]/50 p-4">
          <p className="text-sm">Vale por 15 minutos, uma única vez. Não será mostrado de novo.</p>
          <p data-testid="reset-link" className="mt-2 break-all font-mono text-xs">
            {link}
          </p>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                setMessage("Link copiado.");
              } catch {
                setMessage("Selecione o link e copie.");
              }
            }}
            className="btn mt-3"
          >
            Copiar link
          </button>
          {message && (
            <p role="status" className="mt-2 text-sm">
              {message}
            </p>
          )}
        </div>
      )}

      {status && status.history.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm text-[var(--muted)]">
          {status.history.map((item) => (
            <li key={item.id}>
              {new Date(item.createdAt).toLocaleString("pt-BR")}: {ACTIONS[item.action] ?? item.action} ({item.actor})
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
