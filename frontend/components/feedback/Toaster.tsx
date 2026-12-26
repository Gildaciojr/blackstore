"use client";

import Link from "next/link";
import { Check, X } from "lucide-react";
import { useToast } from "@/store/toast";

const STYLE = {
  success: "border-[var(--gold)]/50",
  error: "border-red-400/60",
  info: "border-[var(--gold)]/50",
} as const;

export default function Toaster() {
  const toasts = useToast((s) => s.toasts);
  const dismiss = useToast((s) => s.dismiss);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-20 z-[200] flex flex-col items-center gap-2 px-4 md:top-28 md:items-end md:px-8"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.kind === "error" ? "alert" : "status"}
          className={`bs-toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border bg-[#141416] p-4 text-sm text-white shadow-2xl ${STYLE[toast.kind]}`}
        >
          {toast.kind === "success" && (
            <span
              aria-hidden
              className="bs-pop flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--gold)] text-black"
            >
              <Check size={14} strokeWidth={3} />
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="break-words leading-relaxed">{toast.message}</p>
            {toast.action && (
              <Link
                href={toast.action.href}
                onClick={() => dismiss(toast.id)}
                className="mt-2 inline-block py-1 font-medium text-[var(--gold)] underline underline-offset-4"
              >
                {toast.action.label}
              </Link>
            )}
          </div>
          <button
            type="button"
            aria-label="Fechar aviso"
            onClick={() => dismiss(toast.id)}
            className="-m-2 flex h-11 w-11 shrink-0 items-center justify-center text-white/60 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>
      ))}
    </div>
  );
}
