"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { apiFetch } from "@/lib/api";
import RecoveryCode from "@/components/account/RecoveryCode";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { errorMessage } from "@/store/toast";
import { formatCpf, formatPhone, isValidCpf, onlyDigits } from "@/lib/validation";

type Profile = {
  name: string;
  surname: string;
  email: string;
  phone: string | null;
  cpf: string | null;
};

type Form = { name: string; surname: string; phone: string; cpf: string };
type Errors = Partial<Record<keyof Form, string>>;

const FIELDS: {
  key: keyof Form;
  label: string;
  autoComplete: string;
  inputMode?: "tel" | "numeric";
  format?: (value: string) => string;
}[] = [
  { key: "name", label: "Nome", autoComplete: "given-name" },
  { key: "surname", label: "Sobrenome", autoComplete: "family-name" },
  { key: "phone", label: "Telefone com DDD", autoComplete: "tel", inputMode: "tel", format: formatPhone },
  { key: "cpf", label: "CPF", autoComplete: "off", inputMode: "numeric", format: formatCpf },
];

function validate(form: Form): Errors {
  const errors: Errors = {};
  if (!form.name.trim()) errors.name = "Informe o seu nome.";
  if (!form.surname.trim()) errors.surname = "Informe o seu sobrenome.";
  const phone = onlyDigits(form.phone);
  if (phone && phone.length < 10) errors.phone = "Informe o telefone com DDD.";
  if (form.cpf && !isValidCpf(form.cpf)) errors.cpf = "CPF inválido. Confira os números.";
  return errors;
}

export default function ProfilePage() {
  const user = useRequireAuth();
  const [email, setEmail] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<Profile>(`/customer/${user.id}/profile`)
      .then((profile) => {
        setEmail(profile.email);
        setForm({
          name: profile.name,
          surname: profile.surname,
          phone: formatPhone(profile.phone ?? ""),
          cpf: formatCpf(profile.cpf ?? ""),
        });
      })
      .catch((error: unknown) => {
        setMessage({ ok: false, text: errorMessage(error, "Não foi possível carregar seus dados.") });
      });
  }, [user]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user || !form || saving) return;

    const found = validate(form);
    setErrors(found);
    setMessage(null);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    try {
      await apiFetch(`/customer/${user.id}/profile`, {
        method: "PATCH",
        body: JSON.stringify({
          name: form.name.trim(),
          surname: form.surname.trim(),
          phone: onlyDigits(form.phone),
          cpf: onlyDigits(form.cpf),
        }),
      });
      setMessage({ ok: true, text: "Dados salvos." });
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error, "Não foi possível salvar. Tente novamente.") });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mx-auto min-h-[70vh] w-full max-w-xl px-4 py-10 md:py-16">
      <Link href="/account" className="inline-flex min-h-11 items-center text-sm text-white/60 hover:text-[var(--gold)]">
        ← Minha conta
      </Link>
      <h1 className="mt-2 text-3xl font-light">Meus dados</h1>

      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`mt-6 text-sm ${message.ok ? "text-emerald-400" : "text-red-400"}`}
        >
          {message.text}
        </p>
      )}

      {!form && !message && <p className="mt-6 text-sm text-white/60">Carregando...</p>}

      {form && (
        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
          <div>
            <p className="text-xs uppercase tracking-widest text-white/65">E-mail</p>
            <p className="mt-1 break-all text-sm text-white/80">{email}</p>
          </div>

          {FIELDS.map((field) => (
            <div key={field.key}>
              <label htmlFor={`profile-${field.key}`} className="mb-2 block text-xs uppercase tracking-widest text-white/60">
                {field.label}
              </label>
              <input
                id={`profile-${field.key}`}
                value={form[field.key]}
                autoComplete={field.autoComplete}
                inputMode={field.inputMode}
                aria-invalid={Boolean(errors[field.key])}
                aria-describedby={errors[field.key] ? `profile-${field.key}-error` : undefined}
                onChange={(event) => {
                  const value = field.format ? field.format(event.target.value) : event.target.value;
                  setForm({ ...form, [field.key]: value });
                }}
                className="w-full rounded-xl border border-white/15 bg-black/60 px-4 py-3 text-base outline-none focus:border-[var(--gold)]"
              />
              {errors[field.key] && (
                <p id={`profile-${field.key}-error`} className="mt-1 text-xs text-red-400">
                  {errors[field.key]}
                </p>
              )}
            </div>
          ))}

          <button
            type="submit"
            disabled={saving}
            className="min-h-12 w-full rounded-full bg-[var(--gold)] px-6 text-xs font-semibold uppercase tracking-[0.25em] text-black disabled:opacity-60"
          >
            {saving ? "Salvando..." : "Salvar dados"}
          </button>
        </form>
      )}

      {form && <RecoveryCode />}
    </section>
  );
}
