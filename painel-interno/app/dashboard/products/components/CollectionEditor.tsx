"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Shirt } from "lucide-react";
import { notify, notifyError } from "@/components/ui/feedback";
import SearchInput from "@/components/ui/SearchInput";
import { EmptyState } from "@/components/ui/states";
import Thumb from "@/components/ui/Thumb";
import { ApiError } from "@/lib/api";
import { money } from "@/lib/commerce";
import { useResource } from "@/lib/resource";
import { useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { applyFilters, DEFAULT_FILTERS, priceRange } from "../catalog";
import { type Collection, COLLECTIONS_PATH, rebase, sameIds } from "../collections";
import type { Category, Product } from "../types/types";
import { readCollections, useCollectionSave } from "./useCollectionSave";
import { saveMessage } from "./useProductSave";

const amount = (count: number) => (count > 1 ? `os ${count}` : String(count));

type Failure = { text: string; conflict: boolean };

/** Escolha dos produtos de uma coleção. Tudo é gravado de uma vez, ou nada é. */
export default function CollectionEditor({
  collection,
  products,
}: {
  collection: Collection;
  products: Product[];
}) {
  /** Leitura em que a edição se apoia; troca somente depois de salvar ou recarregar. */
  const [base, setBase] = useState(collection);
  const [ids, setIds] = useState(() => new Set(collection.productIds));
  const [q, setQ] = useState("");
  const [categoria, setCategoria] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [reloading, setReloading] = useState(false);
  const categories = useResource<Category[]>("/categories");
  const { saveCollection, saving } = useCollectionSave();

  const stored = useMemo(() => new Set(base.productIds), [base]);
  const added = [...ids].filter((id) => !stored.has(id)).length;
  const removed = base.productIds.filter((id) => !ids.has(id)).length;
  const dirty = added + removed > 0;
  const busy = saving || reloading;
  useUnsavedGuard(dirty, saving, "nesta coleção");

  // Uma leitura mais nova só entra na tela se nada foi marcado ainda.
  const [seen, setSeen] = useState(collection);
  if (collection !== seen) {
    setSeen(collection);
    if (!dirty && !busy) {
      setBase(collection);
      setIds(new Set(collection.productIds));
    }
  }

  const found = useMemo(
    () => applyFilters(products, { ...DEFAULT_FILTERS, q, categoria }),
    [products, q, categoria],
  );
  // O que foi desmarcado continua à vista até salvar, para poder ser desfeito.
  const visible = onlySelected
    ? found.filter((product) => ids.has(product.id) || stored.has(product.id))
    : found;
  const filtered = q.trim() !== "" || categoria !== "";
  const marked = visible.filter((product) => ids.has(product.id)).length;

  function toggle(list: Product[], on: boolean) {
    setIds((current) => {
      const next = new Set(current);
      for (const { id } of list) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function save() {
    if (busy || !dirty) return;
    setFailure(null);
    try {
      const result = await saveCollection(base, [...ids]);
      if (!result) return;
      setBase(result.value);
      setIds(new Set(result.value.productIds));
      const total = result.value.productIds.length;
      notify(
        `${result.recovered ? "A resposta se perdeu, mas conferimos: " : ""}${base.name} está com ${total} ${
          total === 1 ? "produto" : "produtos"
        }.`,
      );
    } catch (error) {
      setFailure({
        text: saveMessage(error),
        // Conflito ou produto excluído: só continua a partir da seleção atual.
        conflict: error instanceof ApiError && [400, 409].includes(error.status),
      });
    }
  }

  /** Busca a seleção atual e refaz sobre ela o que foi marcado e desmarcado aqui. */
  async function reload() {
    setReloading(true);
    try {
      const fresh = (await readCollections()).find((item) => item.id === base.id);
      if (!fresh) throw new Error("A coleção não existe mais.");
      const known = new Set([...products.map((product) => product.id), ...fresh.productIds]);
      const next = rebase(fresh.productIds, base.productIds, [...ids]).filter((id) => known.has(id));
      setBase(fresh);
      setIds(new Set(next));
      setFailure(null);
      notify(
        sameIds(next, fresh.productIds)
          ? "A seleção atual já tem as suas mudanças."
          : "Seleção atualizada com as suas mudanças. Confira e salve.",
      );
    } catch (error) {
      notifyError(error, "Não foi possível abrir a seleção atual.");
    } finally {
      setReloading(false);
    }
  }

  return (
    <section className="space-y-5">
      <header className="flex items-start gap-2">
        <Link href={COLLECTIONS_PATH} aria-label="Voltar para coleções" className="icon-btn -ml-2">
          <ArrowLeft size={20} aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="page-title break-words">{base.name}</h1>
          <p className="mt-1 text-sm text-[var(--muted2)]">
            Marque os produtos que aparecem neste filtro da loja.
          </p>
        </div>
      </header>

      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchInput value={q} onChange={setQ} placeholder="Buscar por nome" className="lg:max-w-md" />
        <select
          aria-label="Categoria"
          className="input lg:!w-auto"
          value={categoria}
          onChange={(event) => setCategoria(event.target.value)}
        >
          <option value="">Todas as categorias</option>
          {(categories.data ?? []).map((category) => (
            <option key={category.id} value={category.id}>
              {category.name}
            </option>
          ))}
        </select>
        <div role="group" aria-label="Mostrar" className="flex gap-2">
          <button
            type="button"
            aria-pressed={!onlySelected}
            onClick={() => setOnlySelected(false)}
            className="chip !min-h-11 flex-1 justify-center lg:!min-h-10"
          >
            Todos
          </button>
          <button
            type="button"
            aria-pressed={onlySelected}
            onClick={() => setOnlySelected(true)}
            className="chip !min-h-11 flex-1 justify-center tabular-nums lg:!min-h-10"
          >
            Selecionados ({ids.size})
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p aria-live="polite" className="mr-auto text-sm tabular-nums text-[var(--muted2)]">
          {visible.length} {visible.length === 1 ? "produto" : "produtos"}{" "}
          {filtered ? "nesta busca" : "na lista"}, {marked}{" "}
          {marked === 1 ? "selecionado" : "selecionados"}
        </p>
        {visible.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || marked === visible.length}
              onClick={() => toggle(visible, true)}
              className="btn"
            >
              Selecionar {amount(visible.length)} da {filtered ? "busca" : "lista"}
            </button>
            <button
              type="button"
              disabled={busy || marked === 0}
              onClick={() => toggle(visible, false)}
              className="btn"
            >
              Desmarcar {amount(marked)} da {filtered ? "busca" : "lista"}
            </button>
          </div>
        )}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Shirt}
          title={onlySelected && !filtered ? "Nenhum produto selecionado" : "Nenhum produto encontrado"}
        >
          {onlySelected && !filtered
            ? "Abra Todos e marque as peças desta coleção."
            : "Mude a busca, a categoria ou volte para Todos."}
        </EmptyState>
      ) : (
        <fieldset disabled={busy} className="min-w-0">
          <legend className="sr-only">Produtos de {base.name}</legend>
          <ul className="grid gap-2 md:grid-cols-2 2xl:grid-cols-3">
            {visible.map((product) => (
              <ProductOption
                key={product.id}
                product={product}
                checked={ids.has(product.id)}
                saved={stored.has(product.id)}
                onChange={(on) => toggle([product], on)}
              />
            ))}
          </ul>
        </fieldset>
      )}

      <div
        data-action-bar
        className="safe-bottom sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--line)] bg-[var(--bg)] px-4 pt-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
      >
        {/* Junto do botão Salvar: numa lista longa, o aviso no fim da página não seria visto. */}
        {failure && (
          <div
            role="alert"
            className="flex w-full flex-col gap-3 rounded-xl border border-red-400/40 bg-red-400/10 p-3 text-sm sm:flex-row sm:items-center"
          >
            <p className="flex-1 break-words text-red-200">{failure.text}</p>
            {failure.conflict && (
              <button type="button" disabled={busy} onClick={() => void reload()} className="btn">
                Atualizar e manter minhas mudanças
              </button>
            )}
          </div>
        )}
        <p aria-live="polite" className="mr-auto text-sm tabular-nums">
          <strong>{ids.size}</strong> {ids.size === 1 ? "selecionado" : "selecionados"}
          <span className="block text-[13px] text-[var(--muted2)]">
            {dirty
              ? [added > 0 && `${added} a incluir`, removed > 0 && `${removed} a retirar`]
                  .filter(Boolean)
                  .join(", ")
              : "Tudo salvo"}
          </span>
        </p>
        {dirty && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setIds(new Set(base.productIds));
              setFailure(null);
            }}
            className="btn btn-quiet !px-3"
          >
            Desfazer
          </button>
        )}
        <button
          type="button"
          disabled={busy || !dirty}
          onClick={() => void save()}
          className="btn btn-primary min-w-28"
        >
          {busy && <Loader2 size={16} aria-hidden className="animate-spin" />}
          {saving ? "Salvando..." : "Salvar"}
        </button>
      </div>
    </section>
  );
}

function ProductOption({
  product,
  checked,
  saved,
  onChange,
}: {
  product: Product;
  checked: boolean;
  saved: boolean;
  onChange: (on: boolean) => void;
}) {
  const { min, max } = priceRange(product);
  const status = saved ? (checked ? "Na coleção" : "Será retirado") : checked ? "Será incluído" : null;

  return (
    <li>
      <label
        className={`flex h-full min-h-20 cursor-pointer items-center gap-3 rounded-xl border p-2.5 pr-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--gold)] ${
          checked
            ? "border-[var(--gold)]/60 bg-[var(--gold-soft)]"
            : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--line-2)]"
        }`}
      >
        <Thumb src={product.image} size={128} className="h-[70px] w-14" />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-medium leading-snug">{product.name}</span>
          <span className="mt-0.5 block text-sm tabular-nums text-[var(--muted)]">
            {money(min / 100)}
            {max !== min && ` a ${money(max / 100)}`}
          </span>
          {(status || product.active === false) && (
            <span className="mt-1 flex flex-wrap gap-x-3 text-[12.5px]">
              {status && (
                <span className={saved && !checked ? "text-red-300" : "text-[var(--gold-2)]"}>{status}</span>
              )}
              {product.active === false && <span className="text-amber-300">Fora da loja</span>}
            </span>
          )}
        </span>
        <input
          type="checkbox"
          className="h-6 w-6 shrink-0 accent-[var(--gold)] outline-none"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
      </label>
    </li>
  );
}
