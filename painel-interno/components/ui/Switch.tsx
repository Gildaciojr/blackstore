"use client";

type Props = {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** Texto visível ao lado; sem ele, o nome fica só para leitores de tela. */
  children?: React.ReactNode;
  disabled?: boolean;
};

export default function Switch({ checked, onChange, label, children, disabled }: Props) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 lg:min-h-9">
      <input
        type="checkbox"
        role="switch"
        aria-label={children ? undefined : label}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden
        className="relative h-6 w-10 shrink-0 rounded-full bg-white/20 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform peer-checked:bg-[var(--gold)] peer-checked:after:translate-x-4 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--gold)] peer-disabled:opacity-50"
      />
      {children && <span className="min-w-0 text-sm">{children}</span>}
    </label>
  );
}
