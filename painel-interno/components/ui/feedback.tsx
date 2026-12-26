"use client";

import { create } from "zustand";
import { CheckCircle2, CircleAlert, X } from "lucide-react";
import ConfirmModal from "./ConfirmModal";

type Notice = { id: number; ok: boolean; text: string };
type Question = {
  title: string;
  description?: React.ReactNode;
  confirmText?: string;
  cancelText?: string;
  tone?: "danger" | "primary";
};

type Feedback = {
  notices: Notice[];
  question: (Question & { answer: (value: boolean) => void }) | null;
};

const useFeedback = create<Feedback>(() => ({ notices: [], question: null }));
let next = 1;

const dismiss = (id: number) =>
  useFeedback.setState((state) => ({ notices: state.notices.filter((item) => item.id !== id) }));

/** Aviso curto que some sozinho; o de erro fica mais tempo na tela. */
export function notify(text: string, ok = true) {
  const id = next++;
  useFeedback.setState((state) => ({ notices: [...state.notices.slice(-2), { id, ok, text }] }));
  setTimeout(() => dismiss(id), ok ? 4500 : 9000);
}

export const notifyError = (failure: unknown, fallback: string) =>
  notify(failure instanceof Error ? `${fallback} ${failure.message}` : fallback, false);

/** Pergunta em janela própria, no lugar do confirm() do navegador. */
export function ask(question: Question): Promise<boolean> {
  useFeedback.getState().question?.answer(false);
  return new Promise((resolve) => {
    useFeedback.setState({
      question: {
        ...question,
        answer: (value) => {
          useFeedback.setState({ question: null });
          resolve(value);
        },
      },
    });
  });
}

export default function FeedbackHost() {
  const { notices, question } = useFeedback();
  return (
    <>
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 top-4 z-[90] flex flex-col items-center gap-2 sm:left-auto sm:right-6 sm:items-end"
      >
        {notices.map((notice) => (
          <div
            key={notice.id}
            role={notice.ok ? "status" : "alert"}
            className="bs-in pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border border-[var(--line-2)] bg-[var(--surface-2)] py-3 pl-4 pr-2 text-sm shadow-lg shadow-black/40"
          >
            {notice.ok ? (
              <CheckCircle2 size={18} aria-hidden className="mt-0.5 shrink-0 text-emerald-400" />
            ) : (
              <CircleAlert size={18} aria-hidden className="mt-0.5 shrink-0 text-red-400" />
            )}
            <p className="min-w-0 flex-1 break-words leading-snug">{notice.text}</p>
            <button
              type="button"
              aria-label="Dispensar aviso"
              onClick={() => dismiss(notice.id)}
              className="-my-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white/60 hover:text-white"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <ConfirmModal
        open={question !== null}
        title={question?.title ?? ""}
        description={question?.description}
        confirmText={question?.confirmText}
        cancelText={question?.cancelText}
        tone={question?.tone}
        onConfirm={() => question?.answer(true)}
        onCancel={() => question?.answer(false)}
      />
    </>
  );
}
