"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { LifeBuoy, Mail, MessageCircle } from "lucide-react";
import { mailtoLink } from "@/lib/contact";
import { whatsappLink } from "@/lib/whatsapp";

const TOPICS = [
  { href: "/trocas#troca-por-preferencia", label: "Troca" },
  { href: "/trocas#arrependimento", label: "Devolução" },
  { href: "/trocas#cancelamento", label: "Cancelamento" },
  { href: "/trocas#defeitos", label: "Produto com defeito" },
  { href: "/trocas#item-errado", label: "Produto diferente do pedido" },
];

/** Orientações e contato. Só abre o WhatsApp ou o e-mail: nada é enviado nem registrado. */
export default function OrderHelp({ orderId }: { orderId: string }) {
  const box = useRef<HTMLDetailsElement>(null);
  const number = `#${orderId.slice(0, 8)}`;
  const message = `Olá! Preciso de ajuda com o pedido ${number} (código ${orderId}).`;

  // O pedido chega depois da página: a âncora vinda da lista é aplicada aqui.
  useEffect(() => {
    if (window.location.hash !== "#ajuda" || !box.current) return;
    box.current.open = true;
    box.current.scrollIntoView({ block: "start" });
  }, []);

  return (
    <details
      id="ajuda"
      ref={box}
      className="scroll-mt-24 md:scroll-mt-28 rounded-3xl border border-white/10 bg-white/[0.02] px-5 sm:px-6"
    >
      <summary className="flex min-h-14 cursor-pointer items-center gap-3 text-sm text-white/85 hover:text-[var(--gold)]">
        <LifeBuoy size={17} aria-hidden className="shrink-0 text-[var(--gold)]" />
        Preciso de ajuda com este pedido
      </summary>

      <div className="border-t border-white/10 py-5">
        <ul className="flex flex-wrap gap-x-5 text-sm text-white/75">
          {TOPICS.map((topic) => (
            <li key={topic.href}>
              <Link
                href={topic.href}
                prefetch={false}
                className="inline-block py-2 underline underline-offset-4 hover:text-[var(--gold)]"
              >
                {topic.label}
              </Link>
            </li>
          ))}
        </ul>

        <div className="mt-4 flex flex-col sm:flex-row gap-3">
          <a
            href={whatsappLink(message)}
            target="_blank"
            rel="noopener noreferrer"
            className="bs-btn bs-btn-primary"
          >
            <MessageCircle size={16} aria-hidden /> WhatsApp
          </a>
          <a href={mailtoLink(`Ajuda com o pedido ${number}`, message)} className="bs-btn bs-btn-secondary">
            <Mail size={16} aria-hidden /> E-mail
          </a>
        </div>
        <p className="mt-3 text-xs text-white/60">
          Os botões apenas abrem a mensagem preenchida. A solicitação só chega até nós depois que você
          a enviar.
        </p>
      </div>
    </details>
  );
}
