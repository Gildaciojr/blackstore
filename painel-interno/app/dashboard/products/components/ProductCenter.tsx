"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Layers, Plus, Shirt, Tags, X } from "lucide-react";
import { ask, notify, notifyError } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import Pagination from "@/components/ui/Pagination";
import { EmptyState, LoadError, RowsSkeleton } from "@/components/ui/states";
import { apiFetch } from "@/lib/api";
import { type CommerceRules } from "@/lib/commerce";
import { updateResource, useResource } from "@/lib/resource";
import { useMedia } from "@/lib/useMedia";
import { applyFilters, type Filters, readFilters, writeFilters } from "../catalog";
import {
  LIST_PATH,
  readPlace,
  rememberPlace,
  setSelection,
  toggleSelection,
  useSelection,
} from "../session";
import type { Category, Product } from "../types/types";
import { COLLECTIONS_PATH } from "../collections";
import { isUnknown } from "../outcome";
import { BULK_PRICES_ENABLED } from "../features";
import ProductFilters from "./ProductFilters";
import ProductTable from "./ProductTable";
import QuickEdit from "./QuickEdit";
import { PRODUCTS } from "./useProductSave";

const PAGE_SIZE = 40;

export default function ProductCenter() {
  const search = useSearchParams().toString();
  const [filters, setFilters] = useState<Filters>(() => readFilters(search));
  /** Último endereço escrito por esta tela, para distinguir de um link do menu. */
  const [written, setWritten] = useState(search);
  const [seen, setSeen] = useState(search);
  if (search !== seen) {
    setSeen(search);
    if (search !== written) {
      setWritten(search);
      setFilters(readFilters(search));
    }
  }

  const products = useResource<Product[]>(PRODUCTS);
  const categories = useResource<Category[]>("/categories");
  const rules = useResource<CommerceRules>("/commerce");
  const selected = useSelection((state) => state.ids);
  const wide = useMedia("(min-width: 1024px)");
  const [quick, setQuick] = useState<Product | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);

  // Filtros no endereço: recarregar, voltar e compartilhar abrem a mesma lista.
  useEffect(() => {
    const next = writeFilters(filters);
    if (next === written) return;
    const timer = setTimeout(() => {
      setWritten(next);
      window.history.replaceState(null, "", next ? `${LIST_PATH}?${next}` : LIST_PATH);
    }, 200);
    return () => clearTimeout(timer);
  }, [filters, written]);

  const found = useMemo(
    () => applyFilters(products.data ?? [], filters),
    [products.data, filters],
  );
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE));
  const page = Math.min(filters.p, pages);
  const visible = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const ready = products.data !== undefined;

  // Volta ao ponto da lista em que a pessoa abriu o produto.
  const restored = useRef(false);
  useEffect(() => {
    if (!ready || restored.current) return;
    restored.current = true;
    const place = readPlace();
    if (!place?.id || place.search !== writeFilters(readFilters(window.location.search))) return;
    rememberPlace({ ...place, id: null });
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: place.y, behavior: "instant" });
      setHighlight(place.id);
    });
    const timer = setTimeout(() => setHighlight(null), 2500);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [ready]);

  const change = (next: Partial<Filters>) =>
    setFilters((current) => ({ ...current, p: 1, ...next }));

  const open = (product: Product) =>
    rememberPlace({ search: writeFilters(filters), y: window.scrollY, id: product.id });

  async function remove(product: Product) {
    const sure = await ask({
      title: `Excluir ${product.name}?`,
      description:
        "A exclusão não pode ser desfeita. Produtos com pedidos ou em sacolas não são excluídos: nesse caso, tire o produto da loja.",
      confirmText: "Excluir produto",
    });
    if (!sure) return;
    try {
      await apiFetch(`${PRODUCTS}/${product.id}`, { method: "DELETE" });
      updateResource<Product[]>(PRODUCTS, (list) => list.filter((item) => item.id !== product.id));
      setSelection(selected.filter((id) => id !== product.id));
      notify("Produto excluído.");
    } catch (failure) {
      notifyError(
        failure,
        isUnknown(failure)
          ? "Sem resposta: não sabemos se o produto foi excluído. Atualize a lista."
          : "O produto não foi excluído.",
      );
    }
  }

  return (
    <section className="space-y-5">
      <PageHeader
        title="Produtos"
        actions={
          <>
            <Link href={COLLECTIONS_PATH} className="btn">
              <Layers size={17} aria-hidden />
              Coleções
            </Link>
            <Link
              href={`${LIST_PATH}/new`}
              onClick={() =>
                rememberPlace({ search: writeFilters(filters), y: window.scrollY, id: null })
              }
              className="btn btn-primary"
            >
              <Plus size={17} aria-hidden />
              Novo produto
            </Link>
          </>
        }
      />

      <ProductFilters filters={filters} categories={categories.data ?? []} onChange={change} />

      {products.error && (
        <LoadError message={products.error} stale={ready} onRetry={() => void products.refresh()} />
      )}
      {!ready && !products.error && <RowsSkeleton rows={8} height={76} />}

      {ready && (
        <>
          <p aria-live="polite" className="text-sm text-[var(--muted2)]">
            {found.length === products.data?.length
              ? `${found.length} ${found.length === 1 ? "produto" : "produtos"}`
              : `${found.length} de ${products.data?.length} produtos`}
          </p>
          {visible.length === 0 ? (
            <EmptyState icon={Shirt} title="Nenhum produto encontrado">
              {products.data?.length === 0
                ? "Cadastre a primeira peça para ela aparecer na loja."
                : "Mude a busca ou limpe os filtros."}
            </EmptyState>
          ) : (
            <ProductTable
              products={visible}
              rules={rules.data}
              view={wide ? filters.ver : "lista"}
              selected={selected}
              highlight={highlight}
              onSelect={toggleSelection}
              onSelectAll={(ids, checked) =>
                setSelection(
                  checked
                    ? [...new Set([...selected, ...ids])]
                    : selected.filter((id) => !ids.includes(id)),
                )
              }
              onOpen={open}
              onQuick={setQuick}
              onDelete={(product) => void remove(product)}
            />
          )}
          <Pagination
            page={page}
            totalPages={pages}
            setPage={(p) => {
              setFilters((current) => ({ ...current, p }));
              window.scrollTo({ top: 0 });
            }}
          />
        </>
      )}

      {BULK_PRICES_ENABLED && selected.length > 0 && (
        <div
          role="region"
          aria-label="Produtos marcados"
          className="bs-in sticky bottom-3 z-20 mx-auto flex w-full max-w-xl items-center gap-2 rounded-xl border border-[var(--line-2)] bg-[var(--surface-2)] p-2 pl-4 shadow-lg shadow-black/50"
        >
          <p className="mr-auto text-sm">
            <strong className="tabular-nums">{selected.length}</strong>{" "}
            {selected.length === 1 ? "marcado" : "marcados"}
          </p>
          <Link href={`${LIST_PATH}/prices`} className="btn btn-primary">
            <Tags size={16} aria-hidden />
            Alterar preços
          </Link>
          <button
            type="button"
            aria-label="Desmarcar todos"
            title="Desmarcar todos"
            onClick={() => setSelection([])}
            className="icon-btn"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
      )}

      {quick && (
        <QuickEdit
          key={quick.id}
          product={quick}
          onClose={() => setQuick(null)}
          onOpenFull={open}
        />
      )}
    </section>
  );
}
