import { Star } from "lucide-react";

/** Estrelas apenas visuais; o texto acessível diz a nota. */
export default function Stars({ value, size = 16 }: { value: number; size?: number }) {
  return (
    <span role="img" aria-label={`${value.toLocaleString("pt-BR")} de 5 estrelas`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((step) => (
        <Star
          key={step}
          size={size}
          aria-hidden="true"
          className={step <= Math.round(value) ? "fill-[var(--gold)] text-[var(--gold)]" : "text-white/30"}
        />
      ))}
    </span>
  );
}
