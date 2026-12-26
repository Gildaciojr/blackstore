"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCircle2, CircleAlert, Loader2, Tags, Undo2, X } from "lucide-react";
import { ask } from "@/components/ui/feedback";
import MoneyInput from "@/components/ui/MoneyInput";
import PageHeader from "@/components/ui/PageHeader";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import Thumb from "@/components/ui/Thumb";
import { apiFetch } from "@/lib/api";
import { money, type CommerceRules } from "@/lib/commerce";
import { parseMoney } from "@/lib/money";
import { refreshResource, useResource } from "@/lib/resource";
import ProductPicker from "./ProductPicker";
import { PRODUCTS, storeProduct } from "./useProductSave";
import { type Size, SIZES } from "../draft";
import { type Operation, type Plan, pricePayload, reversal, simulate } from "../pricing";
import { setSelection, useSelection } from "../session";
import type { Category, Product } from "../types/types";

type Kind = "set" | "add" | "subtract" | "up" | "down";

const KINDS: [Kind, string][] = [
  ["set", "Definir preço"],
  ["add", "Somar valor"],
  ["subtract", "Diminuir valor"],
  ["up", "Aumentar %"],
  ["down", "Diminuir %"],
];

type Outcome = { plan: Plan; stored: Product | null; error: string | null };
type Report = { outcomes: Outcome[]; undone: boolean };

/** Percentual com até duas casas, em centésimos de ponto. */
function parsePercent(text: string): number | null {
  const match = /^(\d{1,4})(?:[.,](\d{1,2}))?\s*%?$/.exec(text.trim());
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

function readOperation(kind: Kind, text: string): Operation | null {
  if (kind === "up" || kind === "down") {
    const hundredths = parsePercent(text);
    if (!hundredths) return null;
    return { type: "percent", hundredths: kind === "up" ? hundredths : -hundredths };
  }
  const value = parseMoney(text);
  if (typeof value !== "number" || value <= 0) return null;
  const cents = Math.round(value * 100);
  if (kind === "set") return { type: "set", cents };
  return { type: "add", cents: kind === "add" ? cents : -cents };
}

export default function BulkPrices() {
  const products = useResource<Product[]>(PRODUCTS);
  const categories = useResource<Category[]>("/categories");
  const rules = useResource<CommerceRules>("/commerce");
  const ids = useSelection((state) => state.ids);

  const [picking, setPicking] = useState(false);
  const [everything, setEverything] = useState(true);
  const [sizes, setSizes] = useState<Size[]>([]);
  const [kind, setKind] = useState<Kind>("set");
  const [text, setText] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [report, setReport] = useState<Report | null>(null);

  const chosen = useMemo(
    () => (products.data ?? []).filter((product) => ids.includes(product.id)),
    [products.data, ids],
  );
  const operation = readOperation(kind, text);
  const ready = operation !== null && (everything || sizes.length > 0);
  const plans = useMemo(
    () =>
      ready && operation
        ? chosen.map((product) =>
            simulate(product, everything ? "all" : sizes, operation, rules.data),
          )
        : [],
    // `operation` é recriada a cada desenho; o texto e o tipo dizem quando ela muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chosen, ready, kind, text, everything, sizes, rules.data],
  );
  const changing = plans.filter((plan) => plan.lines.length > 0);
  const invalid = changing.filter((plan) => plan.invalid);
  const lines = changing.reduce((sum, plan) => sum + plan.lines.length, 0);
  const running = progress !== null;

  useEffect(() => {
    if (!running) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  /**
   * Um produto por vez. Dentro de cada produto, a API grava tudo ou nada e recusa se algum
   * preço mudou depois desta leitura; entre produtos, cada resultado é mostrado.
   */
  async function run(list: Plan[]): Promise<Outcome[]> {
    const outcomes: Outcome[] = [];
    for (const [index, plan] of list.entries()) {
      setProgress({ done: index, total: list.length });
      try {
        const stored = await apiFetch<Product>(`${PRODUCTS}/${plan.product.id}`, {
          method: "PATCH",
          body: JSON.stringify(pricePayload(plan)),
        });
        storeProduct(stored);
        outcomes.push({ plan, stored, error: null });
      } catch (failure) {
        outcomes.push({
          plan,
          stored: null,
          error: failure instanceof Error ? failure.message : "Não foi salvo.",
        });
      }
    }
    setProgress(null);
    void refreshResource(PRODUCTS);
    return outcomes;
  }

  async function apply() {
    if (running || invalid.length > 0 || changing.length === 0) return;
    const sure = await ask({
      tone: "primary",
      title: `Mudar ${lines} ${lines === 1 ? "preço" : "preços"} em ${changing.length} ${changing.length === 1 ? "produto" : "produtos"}?`,
      description:
        "Os novos preços valem na loja assim que cada produto é salvo. Os produtos são salvos um por vez: se algum falhar, os outros continuam e a tela mostra quais não mudaram. Pedidos já feitos não mudam.",
      confirmText: "Mudar preços",
    });
    if (!sure) return;
    setReport({ outcomes: await run(changing), undone: false });
    setText("");
  }

  async function undo() {
    if (!report || running) return;
    const done = report.outcomes.filter((outcome) => outcome.stored);
    const sure = await ask({
      tone: "primary",
      title: `Voltar os preços de ${done.length} ${done.length === 1 ? "produto" : "produtos"}?`,
      description: "Um preço que tenha mudado de novo depois desta alteração não é tocado.",
      confirmText: "Voltar preços",
    });
    if (!sure) return;
    const outcomes = await run(
      done.flatMap(({ plan, stored }) => (stored ? [reversal(plan, stored)] : [])),
    );
    setReport({ outcomes, undone: true });
  }

  const percent = kind === "up" || kind === "down";

  return (
    <section className="space-y-5">
      <PageHeader
        title="Preços em massa"
        description="Escolha as peças, diga o que muda e confira cada preço antes de gravar."
      />

      {products.error && (
        <LoadError
          message={products.error}
          stale={products.data !== undefined}
          onRetry={() => void products.refresh()}
        />
      )}
      {!products.data && !products.error && <RowsSkeleton rows={3} height={120} />}

      {products.data && (
        <>
          {report && <Result report={report} busy={running} onUndo={() => void undo()} onClose={() => setReport(null)} />}

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
            <div className="card divide-y divide-[var(--line)] xl:sticky xl:top-6">
              <div className="p-4 sm:p-5">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="section-title">
                    {chosen.length === 0
                      ? "Nenhum produto escolhido"
                      : `${chosen.length} ${chosen.length === 1 ? "produto escolhido" : "produtos escolhidos"}`}
                  </h2>
                  <button type="button" className="btn" disabled={running} onClick={() => setPicking(true)}>
                    {chosen.length === 0 ? "Escolher" : "Trocar"}
                  </button>
                </div>
                {chosen.length > 0 && (
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {chosen.slice(0, 8).map((product) => (
                      <li key={product.id} className="badge max-w-full !pr-1 text-[var(--muted)]">
                        <span className="truncate">{product.name}</span>
                        <button
                          type="button"
                          disabled={running}
                          aria-label={`Tirar ${product.name}`}
                          onClick={() => setSelection(ids.filter((id) => id !== product.id))}
                          className="flex h-7 w-7 shrink-0 items-center justify-center text-white/60 hover:text-white"
                        >
                          <X size={14} aria-hidden />
                        </button>
                      </li>
                    ))}
                    {chosen.length > 8 && (
                      <li className="badge text-[var(--muted)]">e mais {chosen.length - 8}</li>
                    )}
                  </ul>
                )}
              </div>

              <fieldset disabled={running} className="p-4 sm:p-5">
                <legend className="sr-only">Onde mudar</legend>
                <p className="label">Onde mudar</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="chip"
                    aria-pressed={everything}
                    onClick={() => setEverything(true)}
                  >
                    Todos os tamanhos
                  </button>
                  {SIZES.map((size) => (
                    <button
                      key={size}
                      type="button"
                      className="chip"
                      aria-pressed={!everything && sizes.includes(size)}
                      onClick={() => {
                        setEverything(false);
                        setSizes((current) =>
                          everything
                            ? [size]
                            : current.includes(size)
                              ? current.filter((item) => item !== size)
                              : [...current, size],
                        );
                      }}
                    >
                      {size}
                    </button>
                  ))}
                </div>
                <p className="hint">
                  {everything
                    ? "Muda o preço-base e os preços personalizados."
                    : "O tamanho passa a ter preço próprio. Produtos de tamanho único não mudam."}
                </p>
              </fieldset>

              <fieldset disabled={running} className="p-4 sm:p-5">
                <legend className="sr-only">O que fazer</legend>
                <p className="label">O que fazer</p>
                <div className="flex flex-wrap gap-2">
                  {KINDS.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      className="chip"
                      aria-pressed={kind === value}
                      onClick={() => {
                        setKind(value);
                        setText("");
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-4 max-w-56">
                  <label htmlFor="b-value" className="label">
                    {percent ? "Percentual" : kind === "set" ? "Novo preço" : "Valor"}
                  </label>
                  {percent ? (
                    <span className="relative block">
                      <input
                        id="b-value"
                        inputMode="decimal"
                        autoComplete="off"
                        placeholder="10"
                        className="input !pr-9 tabular-nums"
                        aria-invalid={text !== "" && !operation}
                        value={text}
                        onChange={(event) => setText(event.target.value)}
                      />
                      <span aria-hidden className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-white/55">
                        %
                      </span>
                    </span>
                  ) : (
                    <MoneyInput
                      id="b-value"
                      placeholder="0,00"
                      aria-invalid={text !== "" && !operation}
                      value={text}
                      onValue={setText}
                    />
                  )}
                  {text !== "" && !operation && (
                    <p role="alert" className="field-error">
                      {percent ? "Use um número, por exemplo 10 ou 7,5." : "Use o formato 129,90."}
                    </p>
                  )}
                </div>
              </fieldset>
            </div>

            <div className="min-w-0 space-y-4">
              {changing.length === 0 ? (
                <EmptyState icon={Tags} title="Simulação">
                  {chosen.length === 0
                    ? "Escolha os produtos para começar."
                    : !ready
                      ? "Informe o que muda para ver os preços novos ao lado dos atuais."
                      : "Nenhum preço muda com estas opções."}
                </EmptyState>
              ) : (
                <>
                  <h2 className="section-title">
                    Simulação: {lines} {lines === 1 ? "preço muda" : "preços mudam"}
                  </h2>
                  {invalid.length > 0 && (
                    <div
                      role="alert"
                      className="flex flex-col gap-3 rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-sm text-red-200 sm:flex-row sm:items-center"
                    >
                      <p className="flex-1">
                        {invalid.length === 1
                          ? "1 produto ficaria com preço inválido."
                          : `${invalid.length} produtos ficariam com preço inválido.`}{" "}
                        Nada é gravado enquanto isso não for resolvido.
                      </p>
                      <button
                        type="button"
                        className="btn"
                        onClick={() =>
                          setSelection(
                            ids.filter((id) => !invalid.some((plan) => plan.product.id === id)),
                          )
                        }
                      >
                        Tirar da lista
                      </button>
                    </div>
                  )}
                  <ul data-simulation className="card divide-y divide-[var(--line)]">
                    {changing.map((plan) => (
                      <PlanRow key={plan.product.id} plan={plan} />
                    ))}
                  </ul>
                  <div className="safe-bottom sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center gap-3 border-t border-[var(--line)] bg-[var(--bg)] px-4 pt-3 sm:mx-0 sm:px-0">
                    <p role="status" className="mr-auto text-sm text-[var(--muted)]">
                      {progress
                        ? `Salvando ${progress.done + 1} de ${progress.total}`
                        : "Nada foi gravado ainda"}
                    </p>
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={running || invalid.length > 0}
                      onClick={() => void apply()}
                    >
                      {running && <Loader2 size={16} aria-hidden className="animate-spin" />}
                      Mudar {lines} {lines === 1 ? "preço" : "preços"}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {picking && products.data && (
        <ProductPicker
          products={products.data}
          categories={categories.data ?? []}
          initial={ids}
          onClose={() => setPicking(false)}
          onDone={(next) => {
            setSelection(next);
            setPicking(false);
          }}
        />
      )}
    </section>
  );
}

function PlanRow({ plan }: { plan: Plan }) {
  return (
    <li className="flex gap-3 p-3 sm:gap-4 sm:p-4">
      <Thumb src={plan.product.image} size={96} className="h-14 w-12" />
      <div className="min-w-0 flex-1">
        <p className="break-words text-sm font-medium">{plan.product.name}</p>
        <ul className="mt-1.5 space-y-1.5">
          {plan.lines.map((line) => (
            <li key={line.size ?? "base"} className="text-sm tabular-nums">
              <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <span className="w-20 shrink-0 text-[var(--muted2)]">
                  {line.size ? `Tam. ${line.size}` : "Preço-base"}
                </span>
                <span className="text-[var(--muted2)] line-through">{money(line.before / 100)}</span>
                <span className={`font-semibold ${line.error ? "text-red-300" : ""}`}>
                  {money(line.after / 100)}
                </span>
                {line.wholesale !== null && (
                  <span className="text-[13px] text-[var(--muted2)]">
                    atacado {money(line.wholesale / 100)}
                  </span>
                )}
              </span>
              {(line.error ?? line.warning) && (
                <span className={`block text-[13px] ${line.error ? "text-red-300" : "text-amber-300"}`}>
                  {line.error ?? line.warning}
                </span>
              )}
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

function Result({
  report,
  busy,
  onUndo,
  onClose,
}: {
  report: Report;
  busy: boolean;
  onUndo: () => void;
  onClose: () => void;
}) {
  const done = report.outcomes.filter((outcome) => outcome.stored).length;
  const failed = report.outcomes.filter((outcome) => outcome.error);
  return (
    <div data-report role="status" className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        {failed.length === 0 ? (
          <CheckCircle2 size={20} aria-hidden className="text-emerald-400" />
        ) : (
          <CircleAlert size={20} aria-hidden className="text-amber-300" />
        )}
        <p className="mr-auto min-w-0 flex-1 text-sm">
          {report.undone ? "Preços devolvidos em " : "Preços alterados em "}
          <strong>
            {done} de {report.outcomes.length}
          </strong>{" "}
          produtos.
        </p>
        {!report.undone && done > 0 && (
          <button type="button" className="btn" disabled={busy} onClick={onUndo}>
            <Undo2 size={16} aria-hidden />
            Voltar preços
          </button>
        )}
        <button type="button" aria-label="Fechar resultado" className="icon-btn" onClick={onClose}>
          <X size={18} aria-hidden />
        </button>
      </div>
      {failed.length > 0 && (
        <ul className="mt-3 space-y-1.5 border-t border-[var(--line)] pt-3 text-sm">
          {failed.map(({ plan, error }) => (
            <li key={plan.product.id} className="break-words">
              <strong className="font-medium">{plan.product.name}</strong> não mudou: {error}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
