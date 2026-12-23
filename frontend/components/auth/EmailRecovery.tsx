"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { PASSWORD_TOO_LONG, passwordTooLong } from "@/lib/password";
import { useAuth } from "@/store/auth";
import { errorMessage } from "@/store/toast";

type Step = "email" | "code" | "password" | "done";

const STEPS = ["E-mail", "Código", "Nova senha"];
const POSITION: Record<Step, number> = { email: 0, code: 1, password: 2, done: 3 };

const inputClass =
  "w-full min-h-12 rounded-xl border border-white/15 bg-black/60 px-4 py-3 text-base outline-none focus:border-[var(--gold)]";
const labelClass = "mb-2 block text-xs uppercase tracking-widest text-white/65";
const primaryClass =
  "flex min-h-12 w-full items-center justify-center rounded-full bg-[var(--gold)] px-6 text-xs font-bold uppercase tracking-[0.2em] text-black disabled:opacity-60";
const linkClass =
  "inline-flex min-h-11 items-center text-sm text-white/70 underline underline-offset-4 hover:text-[var(--gold)] disabled:no-underline disabled:opacity-60";
const cardClass = "mt-5 space-y-4 rounded-2xl border border-white/10 bg-white/[0.02] p-5";

export default function EmailRecovery({ resendSeconds }: { resendSeconds: number }) {
  const logout = useAuth((state) => state.logout);
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  /** Endereço do último pedido aceito: é o único usado nas etapas seguintes. */
  const [sentTo, setSentTo] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  const resendAt = useRef(0);
  /** Trava imediata: o estado `busy` só vale a partir da próxima renderização. */
  const pending = useRef(false);
  const firstField = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  // O foco acompanha a etapa, sem abrir o teclado ao chegar na página.
  useEffect(() => {
    if (started.current) firstField.current?.focus();
    started.current = true;
  }, [step]);

  // Conta a partir do relógio: continua certo se o cliente sair para abrir o e-mail.
  useEffect(() => {
    if (step !== "code") return;
    const tick = () => setWait(Math.max(0, Math.ceil((resendAt.current - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [step]);

  // Uma ação por vez: com os controles travados, nenhuma resposta antiga muda a etapa.
  async function run(action: () => Promise<void>, fallback: string) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await action();
    } catch (failure) {
      setError(errorMessage(failure, fallback));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  async function sendCode(address: string) {
    const answer = await apiFetch<{ resendSeconds?: number }>("/auth/recovery/email/request", {
      method: "POST",
      body: JSON.stringify({ email: address }),
    });
    const seconds = answer.resendSeconds ?? resendSeconds;
    resendAt.current = Date.now() + seconds * 1000;
    setSentTo(address);
    setWait(seconds);
    setCode("");
  }

  function submitEmail(event: FormEvent) {
    event.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setError("Informe um e-mail válido.");
      return;
    }
    const address = email.trim();
    // Voltou sem mudar o endereço: o código enviado continua valendo.
    if (address === sentTo && Date.now() < resendAt.current) {
      setError(null);
      setStep("code");
      return;
    }
    void run(async () => {
      await sendCode(address);
      setStep("code");
    }, "Não foi possível enviar o código.");
  }

  function resend() {
    void run(async () => {
      await sendCode(sentTo);
      setNotice("Pedido refeito. Use somente o código mais recente.");
      firstField.current?.focus();
    }, "Não foi possível reenviar o código.");
  }

  function correctEmail() {
    if (pending.current) return;
    setStep("email");
    setCode("");
    setError(null);
    setNotice(null);
  }

  function submitCode(event: FormEvent) {
    event.preventDefault();
    if (code.length !== 8) {
      setError("Informe os oito dígitos do código.");
      return;
    }
    void run(async () => {
      const issued = await apiFetch<{ token: string }>("/auth/recovery/email/verify", {
        method: "POST",
        body: JSON.stringify({ email: sentTo, code }),
      });
      setToken(issued.token);
      setStep("password");
    }, "Não foi possível verificar o código.");
  }

  function submitPassword(event: FormEvent) {
    event.preventDefault();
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
    void run(async () => {
      await apiFetch("/auth/recovery/reset", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      // A API já recusa as sessões antigas; aqui o navegador também as esquece.
      logout();
      setToken("");
      setPassword("");
      setConfirmation("");
      setStep("done");
    }, "Não foi possível alterar a senha.");
  }

  const feedback: ReactNode = (
    <>
      {error && (
        <p id="recovery-error" role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      <p role="status" className={notice ? "text-sm text-emerald-300" : "sr-only"}>
        {notice}
      </p>
    </>
  );

  return (
    <>
      <ol aria-label="Etapas da recuperação" className="mt-5 grid grid-cols-3 gap-2">
        {STEPS.map((label, index) => (
          <li
            key={label}
            aria-current={POSITION[step] === index ? "step" : undefined}
            className={`border-t-2 pt-2 text-[11px] uppercase tracking-widest ${
              index <= POSITION[step]
                ? "border-[var(--gold)] text-white"
                : "border-white/15 text-white/60"
            }`}
          >
            {label}
          </li>
        ))}
      </ol>

      {step === "email" && (
        <form onSubmit={submitEmail} noValidate className={cardClass}>
          <p className="text-sm leading-relaxed text-white/70">
            Informe o e-mail da sua conta para receber um código de oito dígitos.
          </p>
          <div>
            <label htmlFor="recovery-email" className={labelClass}>
              E-mail
            </label>
            <input
              ref={firstField}
              id="recovery-email"
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              readOnly={busy}
              onChange={(event) => {
                setEmail(event.target.value);
                setError(null);
              }}
              aria-describedby={error ? "recovery-error" : undefined}
              className={inputClass}
            />
          </div>
          {feedback}
          <button type="submit" disabled={busy} className={primaryClass}>
            {busy ? "Enviando..." : "Enviar código"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={submitCode} noValidate className={cardClass}>
          <p className="break-words text-sm leading-relaxed text-white/70">
            Se houver uma conta com <strong className="text-white">{sentTo}</strong>, o código
            chega em instantes. Ele vale por 10 minutos. Confira também o spam.
          </p>
          <div>
            <label htmlFor="recovery-otp" className={labelClass}>
              Código de oito dígitos
            </label>
            {/* Sem maxLength: o texto colado com espaços ou hífen é limpo antes do corte. */}
            <input
              ref={firstField}
              id="recovery-otp"
              name="one-time-code"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              value={code}
              readOnly={busy}
              onChange={(event) => {
                setCode(event.target.value.replace(/\D/g, "").slice(0, 8));
                setError(null);
              }}
              aria-describedby={error ? "recovery-error" : undefined}
              className={`${inputClass} text-center font-mono !text-2xl tracking-[0.4em]`}
            />
          </div>
          {feedback}
          <button type="submit" disabled={busy} className={primaryClass}>
            {busy ? "Aguarde..." : "Confirmar código"}
          </button>
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <button type="button" onClick={correctEmail} disabled={busy} className={linkClass}>
              Corrigir e-mail
            </button>
            <button type="button" onClick={resend} disabled={busy || wait > 0} className={linkClass}>
              {wait > 0 ? `Reenviar em ${wait}s` : "Reenviar código"}
            </button>
          </div>
        </form>
      )}

      {step === "password" && (
        <form onSubmit={submitPassword} noValidate className={cardClass}>
          {/* Ajuda o gerenciador de senhas a guardar a senha na conta certa. */}
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={sentTo}
            readOnly
            hidden
          />
          <p className="text-sm text-white/70">Código confirmado. Crie sua nova senha.</p>
          <div>
            <label htmlFor="recovery-password" className={labelClass}>
              Nova senha
            </label>
            <div className="relative">
              <input
                ref={firstField}
                id="recovery-password"
                name="new-password"
                type={show ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                readOnly={busy}
                onChange={(event) => {
                setPassword(event.target.value);
                setError(null);
              }}
                aria-describedby={error ? "recovery-error" : undefined}
                className={`${inputClass} pr-14`}
              />
              <button
                type="button"
                onClick={() => setShow((current) => !current)}
                aria-label={show ? "Ocultar senhas" : "Mostrar senhas"}
                aria-pressed={show}
                className="absolute inset-y-0 right-1 flex w-12 items-center justify-center text-white/65 hover:text-[var(--gold)]"
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="recovery-confirmation" className={labelClass}>
              Confirmar nova senha
            </label>
            <input
              id="recovery-confirmation"
              name="confirm-password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              value={confirmation}
                readOnly={busy}
              onChange={(event) => {
                setConfirmation(event.target.value);
                setError(null);
              }}
              className={inputClass}
            />
          </div>
          <p className="text-xs text-white/60">Mínimo de 6 caracteres.</p>
          {feedback}
          <button type="submit" disabled={busy} className={primaryClass}>
            {busy ? "Salvando..." : "Salvar nova senha"}
          </button>
          {/* O acesso vale 10 minutos; depois disso é preciso recomeçar. */}
          <button type="button" onClick={correctEmail} disabled={busy} className={linkClass}>
            Pedir outro código
          </button>
        </form>
      )}

      {step === "done" && (
        <div role="status" className="mt-5 rounded-2xl border border-emerald-400/30 p-5">
          <p className="text-sm leading-relaxed">
            Senha alterada. Os acessos anteriores foram encerrados.
          </p>
          <Link href="/login" className={`mt-4 ${primaryClass}`}>
            Entrar na minha conta
          </Link>
        </div>
      )}
    </>
  );
}
