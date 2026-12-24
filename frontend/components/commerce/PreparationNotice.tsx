"use client";

import { Clock } from "lucide-react";
import { preparationMessage } from "@/lib/commerce";
import { useCommerce } from "@/store/commerce";

/** Prazo de preparação, separado do prazo de entrega do frete. */
export default function PreparationNotice({
  days,
  className = "",
}: {
  /** Prazo gravado no pedido; sem ele vale o configurado hoje na loja. */
  days?: { min: number; max: number } | null;
  className?: string;
}) {
  const rules = useCommerce((state) => state.rules);
  const value =
    days !== undefined
      ? days
      : rules
        ? { min: rules.preparationMinDays, max: rules.preparationMaxDays }
        : null;
  if (!value) return null;

  return (
    <p
      data-preparation
      className={`flex items-start gap-2 text-xs leading-relaxed text-white/70 ${className}`}
    >
      <Clock size={14} aria-hidden className="mt-0.5 shrink-0 text-[var(--gold)]" />
      <span>{preparationMessage(value.min, value.max)}</span>
    </p>
  );
}
