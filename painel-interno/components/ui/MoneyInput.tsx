"use client";

import { moneyInput, parseMoney } from "@/lib/money";

type Props = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type" | "inputMode"
> & {
  value: string;
  onValue: (value: string) => void;
};

/** Valor em reais, com teclado numérico no celular. Ao sair do campo, vira 129,90. */
export default function MoneyInput({ value, onValue, className = "", onBlur, ...rest }: Props) {
  return (
    <span className="relative block">
      <span
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-white/55"
      >
        R$
      </span>
      <input
        {...rest}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={value}
        onChange={(event) => onValue(event.target.value)}
        onBlur={(event) => {
          const typed = parseMoney(value);
          if (typeof typed === "number") onValue(moneyInput(typed));
          onBlur?.(event);
        }}
        className={`input !pl-9 tabular-nums ${className}`}
      />
    </span>
  );
}
