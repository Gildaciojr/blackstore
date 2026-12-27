/** Estrutura comum das páginas institucionais, renderizada toda no servidor. */
import Link from "next/link";
import { Mail, MessageCircle, type LucideIcon } from "lucide-react";
import {
  mailtoLink,
  STORE_CNPJ,
  STORE_EMAIL,
  STORE_SITE,
  STORE_TAGLINE,
  STORE_WHATSAPP_DISPLAY,
} from "@/lib/contact";
import { whatsappLink } from "@/lib/whatsapp";

/** Data da última revisão dos textos. Mude junto com o conteúdo. */
export const LEGAL_UPDATED = { iso: "2026-12-24", label: "24 de dezembro de 2026" };

export type LegalSection = {
  id: string;
  title: string;
  icon?: LucideIcon;
  content: React.ReactNode;
};

const PAGES = [
  { href: "/sobre", label: "Sobre a Blackstore" },
  { href: "/trocas", label: "Trocas e Devoluções" },
  { href: "/privacidade", label: "Política de Privacidade" },
  { href: "/termos", label: "Termos de Serviço" },
];

export const textLink =
  "text-[var(--gold)] underline underline-offset-4 decoration-[var(--gold)]/50 hover:decoration-[var(--gold)] break-words";

export default function LegalPage({
  path,
  eyebrow,
  title,
  intro,
  sections,
  subject,
  updated = LEGAL_UPDATED,
}: {
  path: string;
  eyebrow: string;
  title: string;
  intro: React.ReactNode;
  sections: LegalSection[];
  /** Assunto já preenchido no WhatsApp e no e-mail. */
  subject: string;
  /** Quando só esta página mudou depois da última revisão geral. */
  updated?: { iso: string; label: string };
}) {
  return (
    <article className="w-full max-w-3xl mx-auto px-5 sm:px-8 py-10 md:py-16">
      <header className="border-b border-white/10 pb-8">
        <p className="text-[11px] uppercase text-[var(--gold)] mb-3">{eyebrow}</p>
        <h1 className="text-4xl md:text-5xl text-white text-balance">{title}</h1>
        <div className="mt-5 space-y-3 text-[15px] md:text-base text-white/75">{intro}</div>
        <p className="mt-5 text-xs text-white/60">
          Atualizado em <time dateTime={updated.iso}>{updated.label}</time>
        </p>
      </header>

      <nav aria-label="Nesta página" className="border-b border-white/10 py-6">
        <ul className="grid gap-x-8 sm:grid-cols-2">
          {sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                className="block py-1.5 text-sm text-white/70 hover:text-[var(--gold)]"
              >
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {sections.map(({ id, title: heading, icon: Icon, content }) => (
        <section
          key={id}
          id={id}
          aria-labelledby={`${id}-titulo`}
          className="scroll-mt-24 md:scroll-mt-28 border-b border-white/10 py-8 md:py-10"
        >
          <h2 id={`${id}-titulo`} className="bs-display flex items-start gap-3 text-2xl md:text-3xl text-white">
            {Icon && <Icon size={20} aria-hidden className="mt-1 shrink-0 text-[var(--gold)]" />}
            {heading}
          </h2>
          <div className="mt-4 space-y-4 text-[15px] text-white/75 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-2 [&_li]:marker:text-[var(--gold)] [&_h3]:text-white [&_h3]:font-semibold [&_h3]:text-[15px] [&_h3]:pt-2 [&_strong]:text-white [&_strong]:font-semibold">
            {content}
          </div>
        </section>
      ))}

      <section aria-labelledby="atendimento-titulo" className="pt-10">
        <h2 id="atendimento-titulo" className="bs-display text-2xl text-white">
          Fale com a Blackstore
        </h2>
        <p className="mt-3 text-sm text-white/70">{STORE_TAGLINE}</p>
        <p className="mt-2 text-sm text-white/60 break-words">
          CNPJ {STORE_CNPJ} · {STORE_SITE.replace("https://", "")}
        </p>
        <p className="mt-2 text-sm text-white/70 break-words">
          WhatsApp {STORE_WHATSAPP_DISPLAY} ou e-mail {STORE_EMAIL}.
        </p>
        <div className="mt-5 flex flex-col sm:flex-row gap-3">
          <a
            href={whatsappLink(`Olá! Meu assunto é: ${subject}.`)}
            target="_blank"
            rel="noopener noreferrer"
            className="bs-btn bs-btn-primary"
          >
            <MessageCircle size={16} aria-hidden /> Falar pelo WhatsApp
          </a>
          <a href={mailtoLink(subject)} className="bs-btn bs-btn-secondary">
            <Mail size={16} aria-hidden /> Enviar e-mail
          </a>
        </div>

        <nav aria-label="Páginas institucionais" className="mt-10">
          <ul className="flex flex-wrap gap-x-6 text-sm">
            {PAGES.filter((page) => page.href !== path).map((page) => (
              <li key={page.href}>
                <Link href={page.href} prefetch={false} className={`${textLink} inline-block py-2`}>
                  {page.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>
    </article>
  );
}
