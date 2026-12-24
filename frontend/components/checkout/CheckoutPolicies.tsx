/** Condições à mão antes de pagar. Abrem em outra aba para não interromper a compra. */
const POLICIES = [
  { href: "/termos", label: "Termos de Serviço" },
  { href: "/privacidade", label: "Política de Privacidade" },
  { href: "/trocas", label: "Trocas e Devoluções" },
];

export default function CheckoutPolicies() {
  return (
    <nav aria-label="Condições da compra" className="mt-3">
      <ul className="flex flex-wrap justify-center gap-x-4 text-xs text-white/65">
        {POLICIES.map((policy) => (
          <li key={policy.href}>
            <a
              href={policy.href}
              target="_blank"
              rel="noopener"
              className="inline-block py-2 underline underline-offset-4 hover:text-[var(--gold)]"
            >
              {policy.label}
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
