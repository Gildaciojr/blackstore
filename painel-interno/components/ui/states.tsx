import type { LucideIcon } from "lucide-react";

export function EmptyState({
  icon: Icon,
  title,
  children,
}: {
  icon?: LucideIcon;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-12 text-center">
      {Icon && <Icon size={26} aria-hidden className="mb-3 text-[var(--gold)]" strokeWidth={1.5} />}
      <p className="font-medium">{title}</p>
      {children && <div className="mt-2 text-sm text-[var(--muted2)]">{children}</div>}
    </div>
  );
}

/** Falha de leitura nunca aparece como lista vazia. */
export function LoadError({
  message,
  stale,
  onRetry,
}: {
  message: string;
  stale?: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-sm sm:flex-row sm:items-center"
    >
      <p className="flex-1 text-red-200">
        Não foi possível carregar os dados ({message}).
        {stale && " O que aparece abaixo é a última leitura."}
      </p>
      <button type="button" onClick={onRetry} className="btn">
        Tentar de novo
      </button>
    </div>
  );
}

export function RowsSkeleton({ rows = 6, height = 64 }: { rows?: number; height?: number }) {
  return (
    <div role="status" aria-label="Carregando" className="space-y-2">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton" style={{ height }} />
      ))}
    </div>
  );
}
