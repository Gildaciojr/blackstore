"use client";

import { PASSWORD_TOO_LONG, passwordTooLong } from "@/lib/password";
import Image from "next/image";
import Link from "next/link";
import { AlertCircle, ArrowRight, Check, Eye, EyeOff, LoaderCircle } from "lucide-react";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from "react";

import { useAuth } from "@/store/auth";
import { useCart } from "@/store/cart";
import { errorMessage, notify } from "@/store/toast";
import { safeRedirect } from "@/lib/session";
import { formatPhone, isValidEmail, onlyDigits } from "@/lib/validation";
import { STORE_IMAGES } from "@/lib/storeImages";

type RegisterField = "name" | "surname" | "email" | "phone" | "password";

const inputClass =
  "bs-field h-[3.25rem] w-full min-w-0 rounded-xl border bg-[#17171a] px-4 text-base text-white outline-none transition-[border-color,box-shadow] duration-200 placeholder:text-white/45 focus:border-[var(--gold)] focus:shadow-[0_0_0_3px_rgba(212,175,55,.18)] disabled:cursor-not-allowed disabled:opacity-60";

/** Campo com rótulo, marca de preenchido e a mensagem do próprio campo. */
function Field({
  id,
  label,
  note,
  error,
  done = false,
  trailing,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  id: string;
  label: string;
  note?: ReactNode;
  error?: string;
  done?: boolean;
  trailing?: ReactNode;
}) {
  const described = [error && `${id}-erro`, note && `${id}-nota`].filter(Boolean).join(" ");
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-[13px] text-white/75">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={described || undefined}
          className={`${inputClass} ${error ? "border-red-400/80" : "border-white/15"} ${
            trailing ? "pr-14" : done ? "pr-11" : ""
          }`}
          {...input}
        />
        {trailing ??
          (done && (
            <Check
              size={16}
              aria-hidden
              className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[var(--gold)]"
            />
          ))}
      </div>
      {error && (
        <p id={`${id}-erro`} role="alert" className="mt-1.5 text-[13px] text-red-400">
          {error}
        </p>
      )}
      {note && (
        <div id={`${id}-nota`} className="mt-1.5 text-xs text-white/65">
          {note}
        </div>
      )}
    </div>
  );
}

function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? "Ocultar senha" : "Mostrar senha"}
      className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-white/65 transition-colors hover:text-white"
    >
      {shown ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
    </button>
  );
}

function SubmitButton({ loading, busy, children }: { loading: boolean; busy: string; children: ReactNode }) {
  return (
    <button type="submit" disabled={loading} className="bs-btn bs-btn-primary group w-full !min-h-[3.25rem]">
      {loading ? (
        <>
          <LoaderCircle size={17} aria-hidden className="animate-spin" /> {busy}
        </>
      ) : (
        <>
          {children}
          <ArrowRight size={16} aria-hidden className="transition-transform group-hover:translate-x-1" />
        </>
      )}
    </button>
  );
}

export default function LoginPage() {
  const params = useSearchParams();
  const router = useRouter();

  const loginUser = useAuth((state) => state.login);
  const syncGuestCart = useCart((state) => state.syncGuestCart);

  const isAdmin = params.get("admin") === "1";

  const [activeTab, setActiveTab] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);

  const [login, setLogin] = useState({
    email: "",
    password: "",
  });

  const [register, setRegister] = useState({
    name: "",
    surname: "",
    phone: "",
    email: "",
    password: "",
  });

  // Aceita somente redirecionamentos internos (o middleware usa este parâmetro).
  function getCustomerRedirect() {
    return safeRedirect(params.get("redirect"));
  }

  const ready = useAuth((state) => state.ready);
  const user = useAuth((state) => state.user);
  const arrived = useRef(false);
  const expired = params.get("reason") === "expired";

  const [formError, setFormError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  /** Primeiro campo do cadastro que precisa de correção. */
  const [fieldError, setFieldError] = useState<{ field: RegisterField; text: string } | null>(null);

  const buying = getCustomerRedirect().startsWith("/checkout");

  function changeTab(tab: "login" | "register") {
    setActiveTab(tab);
    setFormError(null);
    setFieldError(null);
  }

  function editRegister(field: RegisterField, value: string) {
    setRegister((current) => ({ ...current, [field]: value }));
    setFieldError((current) => (current?.field === field ? null : current));
  }

  // Quem já chega autenticado não precisa ver o formulário.
  useEffect(() => {
    if (!ready || arrived.current) return;
    arrived.current = true;
    if (user && !isAdmin) router.replace(safeRedirect(params.get("redirect")));
  }, [ready, user, isAdmin, params, router]);

  async function handleLogin(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();

    if (loading) {
      return;
    }

    setFormError(null);

    // No login não se impõem regras de senha: quem decide é a API.
    if (!isValidEmail(login.email) || !login.password) {
      setFormError("Informe o seu e-mail e a sua senha.");
      return;
    }

    setLoading(true);

    /*
     * LOGIN ADMINISTRATIVO
     *
     * Continua totalmente separado do fluxo de cliente.
     * Não sincroniza sacola guest e não interfere no carrinho.
     */
    if (isAdmin) {
      try {
        const response = await fetch("/api/admin/login", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            email: login.email,
            password: login.password,
          }),
        });

        if (!response.ok) {
          setLoading(false);
          setFormError("Credenciais inválidas");
          return;
        }

        setLoading(false);
        router.push("/dashboard");
        return;
      } catch (error) {
        console.error("Erro ao realizar login admin:", error);

        setLoading(false);
        setFormError("Erro ao realizar login admin");
        return;
      }
    }

    /*
     * LOGIN DO CLIENTE
     */
    let success: boolean;
    try {
      success = await loginUser(login.email, login.password);
    } catch (error) {
      setLoading(false);
      setFormError(errorMessage(error, "Não foi possível entrar. Tente novamente."));
      return;
    }

    if (!success) {
      setLoading(false);
      setFormError("E-mail ou senha incorretos.");
      return;
    }

    /*
     * A autenticação já foi concluída neste ponto.
     *
     * Agora transferimos para o backend os produtos que o visitante
     * colocou na sacola antes de fazer login.
     */
    try {
      const syncResult = await syncGuestCart();

      setLoading(false);

      if (syncResult.failed > 0) {
        notify.error(
          `${syncResult.failed} item(ns) da sua sacola não puderam ser sincronizados. Revise a sacola antes de finalizar a compra.`,
        );

        router.push("/cart");
        return;
      }

      router.push(getCustomerRedirect());
    } catch (error) {
      console.error("Erro ao sincronizar sacola após login:", error);

      setLoading(false);

      notify.error(
        "Sua conta foi acessada, mas não foi possível sincronizar a sacola. Revise sua sacola antes de continuar.",
      );

      router.push("/cart");
    }
  }

  async function handleRegister(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault();

    if (loading) {
      return;
    }

    setFormError(null);

    const phoneDigits = onlyDigits(register.phone);
    const problem: { field: RegisterField; text: string } | null = !register.name.trim()
      ? { field: "name", text: "Informe o seu nome." }
      : !register.surname.trim()
        ? { field: "surname", text: "Informe o seu sobrenome." }
        : !isValidEmail(register.email)
          ? { field: "email", text: "Informe um e-mail válido." }
          : phoneDigits.length > 0 && phoneDigits.length < 10
            ? { field: "phone", text: "Informe o telefone com DDD." }
            : register.password.length < 6
              ? { field: "password", text: "A senha precisa de pelo menos 6 caracteres." }
              : passwordTooLong(register.password)
                ? { field: "password", text: PASSWORD_TOO_LONG }
                : null;

    setFieldError(problem);
    if (problem) {
      document.getElementById(`register-${problem.field}`)?.focus();
      return;
    }

    setLoading(true);

    try {
      /*
       * CADASTRO DO CLIENTE
       */
      const response = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL}/auth/register`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name: register.name.trim(),
            surname: register.surname.trim(),
            phone: phoneDigits,
            email: register.email.trim(),
            password: register.password,
          }),
        },
      );

      if (!response.ok) {
        setLoading(false);

        const body: unknown = await response.json().catch(() => null);
        const duplicated =
          typeof body === "object" &&
          body !== null &&
          (body as { message?: unknown }).message === "Email já cadastrado";

        setFormError(
          duplicated
            ? "Este e-mail já tem uma conta. Use a aba Entrar."
            : "Não foi possível criar a conta. Confira os dados e tente novamente.",
        );

        return;
      }

      /*
       * Após criar a conta fazemos o login automaticamente,
       * preservando o comportamento atual da Blackstore.
       */
      const success = await loginUser(register.email, register.password);

      if (!success) {
        setLoading(false);

        notify.success("Conta criada com sucesso! Por favor, faça login.");

        setLogin({
          email: register.email,
          password: "",
        });

        setActiveTab("login");
        return;
      }

      /*
       * Conta criada + login concluído.
       *
       * Sincroniza a sacola criada enquanto o cliente ainda
       * navegava anonimamente.
       */
      try {
        const syncResult = await syncGuestCart();

        setLoading(false);

        if (syncResult.failed > 0) {
          notify.error(
            `${syncResult.failed} item(ns) da sua sacola não puderam ser sincronizados. Revise a sacola antes de finalizar a compra.`,
          );

          router.push("/cart");
          return;
        }

        router.push(getCustomerRedirect());
      } catch (error) {
        console.error("Erro ao sincronizar sacola após cadastro:", error);

        setLoading(false);

        notify.error(
          "Sua conta foi criada, mas não foi possível sincronizar a sacola. Revise sua sacola antes de continuar.",
        );

        router.push("/cart");
      }
    } catch (error) {
      console.error("Erro inesperado ao criar conta:", error);

      setLoading(false);
      setFormError("Sem conexão com a loja. Verifique sua internet e tente novamente.");
    }
  }

  const errorOf = (field: RegisterField) =>
    fieldError?.field === field ? fieldError.text : undefined;

  const alertBox = formError && (
    <p
      role="alert"
      className="flex items-start gap-2.5 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300"
    >
      <AlertCircle size={17} aria-hidden className="mt-0.5 shrink-0" />
      {formError}
    </p>
  );

  const passwordToggle = (
    <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((value) => !value)} />
  );

  const tabClass = (selected: boolean) =>
    `relative min-h-12 flex-1 text-sm transition-colors after:absolute after:inset-x-0 after:-bottom-px after:h-[2px] after:origin-left after:bg-[var(--gold)] after:transition-transform after:duration-300 disabled:cursor-not-allowed disabled:opacity-60 ${
      selected
        ? "font-semibold text-white after:scale-x-100"
        : "text-white/65 after:scale-x-0 hover:text-white"
    }`;

  return (
    <section className="relative w-full lg:grid lg:min-h-[calc(100dvh-6rem)] lg:grid-cols-2">
      {/* Fotografia da coleção: só em telas largas, para o formulário abrir a página no celular. */}
      <div className="hidden bg-[#17171a] lg:block">
        <div className="sticky top-24 h-[calc(100dvh-6rem)] overflow-hidden">
          <Image
            src={STORE_IMAGES.product6}
            alt=""
            fill
            fetchPriority="high"
            sizes="50vw"
            className="object-cover object-top"
          />
          <div
            aria-hidden
            className="absolute inset-0 bg-gradient-to-t from-[#0b0b0d]/90 via-[#0b0b0d]/10 via-45% to-transparent"
          />
          <p className="bs-display absolute inset-x-10 bottom-10 max-w-md text-balance text-4xl leading-[1.1] text-white xl:inset-x-14 xl:bottom-14 xl:text-5xl">
            Vista sua presença.
          </p>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[30rem] flex-col justify-center px-5 pb-14 pt-3 sm:px-8 sm:pt-10 lg:py-14">
        <h1 className="text-balance text-[2.1rem] text-white sm:text-5xl">
          {isAdmin
            ? "Acesso restrito"
            : activeTab === "login"
              ? "Bem-vinda de volta"
              : "Crie sua conta"}
        </h1>

        <p className="mt-2 text-sm text-white/70">
          {isAdmin
            ? "Painel de controle do administrador Blackstore."
            : buying
              ? "Entre ou crie sua conta para finalizar a compra. Sua sacola continua guardada."
              : activeTab === "login"
                ? "Acompanhe seus pedidos e compre com mais rapidez."
                : "Leva menos de um minuto."}
        </p>

        {!isAdmin && (
          <div role="group" aria-label="Entrar ou criar conta" className="mt-5 flex border-b border-white/15 sm:mt-7">
            <button
              type="button"
              disabled={loading}
              aria-pressed={activeTab === "login"}
              onClick={() => changeTab("login")}
              className={tabClass(activeTab === "login")}
            >
              Entrar
            </button>
            <button
              type="button"
              disabled={loading}
              aria-pressed={activeTab === "register"}
              onClick={() => changeTab("register")}
              className={tabClass(activeTab === "register")}
            >
              Criar conta
            </button>
          </div>
        )}

        {expired && !isAdmin && (
          <p
            role="status"
            className="mt-5 rounded-xl border border-[var(--gold)]/40 bg-[var(--gold)]/10 px-4 py-3 text-sm text-white/85"
          >
            Sua sessão expirou. Entre novamente para continuar.
          </p>
        )}

        {activeTab === "login" || isAdmin ? (
          <form
            key="login"
            onSubmit={handleLogin}
            noValidate
            aria-busy={loading}
            className="bs-look-in mt-6 space-y-4"
          >
            <Field
              id="login-email"
              name="email"
              label="E-mail"
              type="email"
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              value={login.email}
              placeholder="seu@email.com"
              disabled={loading}
              onChange={(event) =>
                setLogin((current) => ({ ...current, email: event.target.value }))
              }
            />

            <div>
              <Field
                id="login-password"
                name="password"
                label="Senha"
                type={showPassword ? "text" : "password"}
                required
                autoComplete="current-password"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                value={login.password}
                disabled={loading}
                trailing={passwordToggle}
                onChange={(event) =>
                  setLogin((current) => ({ ...current, password: event.target.value }))
                }
              />
              {!isAdmin && (
                <Link
                  href="/forgot-password"
                  prefetch={false}
                  className="inline-flex min-h-11 items-center text-[13px] text-white/80 underline decoration-[var(--gold)] underline-offset-4 hover:text-[var(--gold)]"
                >
                  Esqueci minha senha
                </Link>
              )}
            </div>

            {alertBox}

            <SubmitButton loading={loading} busy="Entrando...">
              {isAdmin ? "Entrar no painel" : "Entrar"}
            </SubmitButton>
          </form>
        ) : (
          <form
            key="register"
            onSubmit={handleRegister}
            noValidate
            aria-busy={loading}
            className="bs-look-in mt-6 space-y-4"
          >
            <div className="grid grid-cols-2 items-start gap-3">
              <Field
                id="register-name"
                name="given-name"
                label="Nome"
                type="text"
                required
                autoComplete="given-name"
                enterKeyHint="next"
                value={register.name}
                disabled={loading}
                error={errorOf("name")}
                done={register.name.trim() !== ""}
                onChange={(event) => editRegister("name", event.target.value)}
              />
              <Field
                id="register-surname"
                name="family-name"
                label="Sobrenome"
                type="text"
                required
                autoComplete="family-name"
                enterKeyHint="next"
                value={register.surname}
                disabled={loading}
                error={errorOf("surname")}
                done={register.surname.trim() !== ""}
                onChange={(event) => editRegister("surname", event.target.value)}
              />
            </div>

            <Field
              id="register-email"
              name="email"
              label="E-mail"
              type="email"
              required
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              value={register.email}
              placeholder="seu@email.com"
              disabled={loading}
              error={errorOf("email")}
              done={isValidEmail(register.email)}
              onChange={(event) => editRegister("email", event.target.value)}
            />

            <Field
              id="register-phone"
              name="tel"
              label="Telefone / WhatsApp (opcional)"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              enterKeyHint="next"
              value={register.phone}
              placeholder="(62) 99999-9999"
              disabled={loading}
              error={errorOf("phone")}
              done={onlyDigits(register.phone).length >= 10}
              onChange={(event) => editRegister("phone", formatPhone(event.target.value))}
            />

            <Field
              id="register-password"
              name="new-password"
              label="Senha"
              type={showPassword ? "text" : "password"}
              required
              minLength={6}
              autoComplete="new-password"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="go"
              value={register.password}
              disabled={loading}
              error={errorOf("password")}
              trailing={passwordToggle}
              note={
                <span
                  className={`inline-flex items-center gap-1.5 transition-colors ${
                    register.password.length >= 6 ? "text-[var(--gold)]" : ""
                  }`}
                >
                  <Check
                    size={13}
                    aria-hidden
                    className={register.password.length >= 6 ? "" : "opacity-40"}
                  />
                  Pelo menos 6 caracteres
                </span>
              }
              onChange={(event) => editRegister("password", event.target.value)}
            />

            {alertBox}

            <SubmitButton loading={loading} busy="Criando conta...">
              Criar minha conta
            </SubmitButton>

            {/* Em outra aba, para não perder o que já foi digitado. */}
            <p className="text-center text-xs leading-relaxed text-white/65">
              Consulte os{" "}
              <a
                href="/termos"
                target="_blank"
                rel="noopener"
                className="text-white/85 underline underline-offset-4 hover:text-[var(--gold)]"
              >
                Termos de Serviço<span className="sr-only"> (abre em nova aba)</span>
              </a>{" "}
              e a{" "}
              <a
                href="/privacidade"
                target="_blank"
                rel="noopener"
                className="text-white/85 underline underline-offset-4 hover:text-[var(--gold)]"
              >
                Política de Privacidade<span className="sr-only"> (abre em nova aba)</span>
              </a>
              .
            </p>
          </form>
        )}
      </div>
    </section>
  );
}
