"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2, Trash2 } from "lucide-react";
import { ask, notify, notifyError } from "@/components/ui/feedback";
import MoneyInput from "@/components/ui/MoneyInput";
import Switch from "@/components/ui/Switch";
import { apiFetch } from "@/lib/api";
import { money, type CommerceRules } from "@/lib/commerce";
import { useResource, updateResource } from "@/lib/resource";
import { useUnsavedGuard } from "@/lib/useUnsavedGuard";
import { toCents, wholesaleCents } from "../catalog";
import {
  draftFrom,
  type DraftErrors,
  emptyDraft,
  fullGrid,
  generateSlug,
  isDirty,
  priceOf,
  type ProductDraft,
  sizesOf,
  validate,
} from "../draft";
import { type Collection, COLLECTIONS, membership, sameIds } from "../collections";
import { isUnknown } from "../outcome";
import { type CollectionChange, handoff, LIST_PATH, listHref } from "../session";
import type { Category, Product } from "../types/types";
import CollectionField from "./CollectionField";
import PhotoManager from "./PhotoManager";
import SizeGrid from "./SizeGrid";
import { readCollections, useCollectionSave } from "./useCollectionSave";
import { PRODUCTS, saveMessage, useProductSave } from "./useProductSave";

function Section({
  title,
  children,
  aside,
}: {
  title: string;
  children: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <section className="card p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Problem({ id, text }: { id: string; text?: string }) {
  if (!text) return null;
  return (
    <p id={id} role="alert" className="field-error">
      {text}
    </p>
  );
}

const noSubscription = () => () => {};

/** Cadastro e edição. `product` é a leitura que serve de base para o que mudou. */
export default function ProductForm({ product }: { product: Product | null }) {
  const router = useRouter();
  /** Leitura em que a edição se apoia; troca somente depois de salvar ou recarregar. */
  const [carried] = useState(() =>
    product && handoff.current?.saved.id === product.id ? handoff.current : null,
  );
  const [saved, setSaved] = useState(carried?.saved ?? product);
  const [draft, setDraft] = useState<ProductDraft>(
    () => carried?.draft ?? (product ? draftFrom(product) : emptyDraft()),
  );
  const mounted = useRef(true);
  useEffect(() => {
    handoff.current = null;
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failure, setFailure] = useState<string | null>(carried?.failure ?? null);
  /** O aviso fica no fim do formulário: quem salvou do começo é levado até ele. */
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (failure) notice.current?.scrollIntoView({ block: "center" });
  }, [failure]);
  const [uploading, setUploading] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  /** A lista reabre com a mesma busca, filtros e posição. */
  const back = useSyncExternalStore(noSubscription, listHref, () => LIST_PATH);

  const categories = useResource<Category[]>("/categories");
  const rules = useResource<CommerceRules>("/commerce");
  const collections = useResource<Collection[]>(COLLECTIONS);
  /** Vazio enquanto ninguém tocar nas coleções: a tela mostra a situação atual. */
  const [picked, setPicked] = useState<CollectionChange | null>(carried?.collections ?? null);
  const { save, saving: savingProduct } = useProductSave();
  const { saveMembership, saving: savingCollections } = useCollectionSave();
  const [submitting, setSubmitting] = useState(false);
  const saving = submitting || savingProduct || savingCollections;

  const current = membership(collections.data ?? [], saved?.id);
  const productDirty = isDirty(draft, saved ? draftFrom(saved) : emptyDraft());
  const collectionsDirty = picked !== null && !sameIds(picked.base, picked.ids);
  const dirty = !leaving && (productDirty || collectionsDirty);

  // Uma leitura mais nova só entra na tela se nada foi digitado. Com edição em curso, a base
  // continua a de quando a tela abriu e a API recusa o que tiver mudado nesse meio tempo.
  const [seen, setSeen] = useState(product);
  if (product && product !== seen) {
    setSeen(product);
    if (!dirty && !saving) {
      setSaved(product);
      setDraft(draftFrom(product));
    }
  }
  useUnsavedGuard(dirty, saving);

  function change(next: Partial<ProductDraft>, ...fields: string[]) {
    setDraft((current) => ({ ...current, ...next }));
    // A mensagem some assim que o campo é corrigido; a conferência volta ao salvar.
    if (fields.some((field) => errors[field])) {
      setErrors((current) =>
        Object.fromEntries(Object.entries(current).filter(([key]) => !fields.includes(key))),
      );
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || uploading) return;
    // Mudar só as coleções não envia nem confere nenhum outro campo.
    const found = !saved || productDirty ? validate(draft, saved) : {};
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) {
      requestAnimationFrame(() => {
        const field = form.current?.querySelector<HTMLElement>(
          '[aria-invalid="true"], [data-invalid="true"]',
        );
        field?.scrollIntoView({ block: "center", behavior: "smooth" });
        field?.focus({ preventScroll: true });
      });
      return;
    }
    if (saved && !dirty) {
      notify("Nada mudou neste produto.");
      return;
    }
    setSubmitting(true);
    try {
      await submit();
    } catch (error) {
      setFailure(saveMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  /** Produto e coleções são gravações separadas: a falha de uma não esconde a outra. */
  async function submit() {
    let stored = saved;
    let checked = false;
    if (!saved || productDirty) {
      const result = await save(draft, saved);
      if (!result) return;
      stored = result.product;
      checked = result.recovered;
      if (saved) {
        setSaved(stored);
        setDraft(draftFrom(stored));
      }
    }
    if (!stored) return;

    let problem: string | null = null;
    if (picked && collectionsDirty) {
      try {
        const result = await saveMembership(stored.id, picked.base, picked.ids);
        if (!result) return;
        checked = checked || result.recovered;
        setPicked(null);
      } catch (error) {
        const reason = saveMessage(error);
        if (saved && !productDirty) problem = reason;
        else {
          problem = `${saved ? "As outras alterações foram salvas" : "O produto foi cadastrado"}, mas falta conferir as coleções. ${reason}`;
        }
      }
    }

    const prefix = checked ? "A resposta se perdeu, mas conferimos: " : "";
    if (saved) {
      if (problem) setFailure(problem);
      else notify(prefix ? `${prefix}as alterações estão salvas.` : "Alterações salvas.");
      return;
    }
    setLeaving(true);
    if (!problem) notify(`${prefix}${stored.name} foi cadastrado.`);
    else notify(problem, false);
    // Quem já saiu desta tela não é puxado de volta.
    if (!mounted.current) return;
    if (problem && picked) {
      handoff.current = { saved: stored, draft: draftFrom(stored), collections: picked, failure: problem };
    }
    router.replace(`${LIST_PATH}/${stored.id}`);
  }

  async function reload() {
    if (!saved) return;
    if (
      dirty &&
      !(await ask({
        title: "Abrir os dados atuais?",
        description: "O que foi digitado nesta tela será trocado pelos dados gravados agora.",
        confirmText: "Abrir dados atuais",
      }))
    ) {
      return;
    }
    try {
      const [list] = await Promise.all([apiFetch<Product[]>(PRODUCTS), readCollections()]);
      updateResource<Product[]>(PRODUCTS, () => list);
      const fresh = list.find((item) => item.id === saved.id);
      if (!fresh) throw new Error("O produto não existe mais.");
      setSaved(fresh);
      setDraft(draftFrom(fresh));
      setPicked(null);
      setErrors({});
      setFailure(null);
    } catch (error) {
      notifyError(error, "Não foi possível abrir os dados atuais.");
    }
  }

  async function remove() {
    if (!saved) return;
    const sure = await ask({
      title: `Excluir ${saved.name}?`,
      description:
        "A exclusão não pode ser desfeita. Produtos com pedidos ou em sacolas não são excluídos: nesse caso, tire o produto da loja.",
      confirmText: "Excluir produto",
    });
    if (!sure) return;
    try {
      await apiFetch(`${PRODUCTS}/${saved.id}`, { method: "DELETE" });
      setLeaving(true);
      updateResource<Product[]>(PRODUCTS, (list) => list.filter((item) => item.id !== saved.id));
      notify("Produto excluído.");
      router.replace(listHref(), { scroll: false });
    } catch (error) {
      notifyError(
        error,
        isUnknown(error)
          ? "Sem resposta: não sabemos se o produto foi excluído. Atualize a lista."
          : "O produto não foi excluído.",
      );
    }
  }

  const base = priceOf(draft.price);
  const wholesale = wholesaleCents(rules.data, toCents(base), draft.wholesaleEnabled);
  const hasGrid = sizesOf(draft).length > 0;
  const old = priceOf(draft.oldPrice);
  const count = Object.keys(errors).length;

  return (
    <form ref={form} onSubmit={handleSubmit} noValidate className="space-y-5">
      <header className="flex items-start gap-2">
        <Link
          href={back}
          scroll={false}
          aria-label="Voltar para produtos"
          className="icon-btn -ml-2"
        >
          <ArrowLeft size={20} aria-hidden />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="page-title break-words">{saved ? saved.name : "Novo produto"}</h1>
          {saved && (
            <p className="mt-1 text-sm text-[var(--muted2)]">
              {saved.active === false ? "Fora da loja" : "À venda na loja"} ·{" "}
              {saved.wholesaleEnabled === false ? "fora do atacado" : "participa do atacado"}
            </p>
          )}
        </div>
      </header>

      {/* Nada muda enquanto grava: a resposta substitui o que está nos campos. */}
      <fieldset
        disabled={saving}
        className="grid min-w-0 grid-cols-1 items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_360px]"
      >
        <div className="min-w-0 space-y-5">
          <Section title="Informações gerais">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label htmlFor="p-name" className="label">
                  Nome
                </label>
                <input
                  id="p-name"
                  name="name"
                  className="input"
                  autoComplete="off"
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby="p-name-e"
                  value={draft.name}
                  onChange={(event) =>
                    change(
                      {
                        name: event.target.value,
                        ...(saved ? {} : { slug: generateSlug(event.target.value) }),
                      },
                      "name",
                    )
                  }
                />
                <Problem id="p-name-e" text={errors.name} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="p-description" className="label">
                  Descrição
                </label>
                <textarea
                  id="p-description"
                  name="description"
                  rows={4}
                  className="input"
                  value={draft.description}
                  onChange={(event) => change({ description: event.target.value })}
                />
              </div>
              <div>
                <label htmlFor="p-category" className="label">
                  Categoria
                </label>
                <select
                  id="p-category"
                  name="categoryId"
                  className="input"
                  aria-invalid={Boolean(errors.categoryId)}
                  aria-describedby="p-category-e"
                  value={draft.categoryId}
                  onChange={(event) => change({ categoryId: event.target.value }, "categoryId")}
                >
                  <option value="">Selecionar</option>
                  {(categories.data ?? []).map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <Problem id="p-category-e" text={errors.categoryId} />
              </div>
              <div>
                <label htmlFor="p-slug" className="label">
                  Endereço na loja (slug)
                </label>
                <input
                  id="p-slug"
                  name="slug"
                  className="input"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={draft.slug}
                  onChange={(event) => change({ slug: generateSlug(event.target.value) })}
                />
                {saved && draft.slug !== saved.slug && (
                  <p className="hint text-amber-300">
                    Links antigos deste produto deixam de funcionar.
                  </p>
                )}
              </div>
            </div>
          </Section>

          <div tabIndex={-1} data-invalid={Boolean(errors.images)} className="outline-none">
            <Section title="Fotografias">
              <PhotoManager
                images={draft.images}
                error={errors.images}
                onBusy={setUploading}
                onAdd={(url) =>
                  setDraft((current) => ({ ...current, images: [...current.images, url] }))
                }
                onChange={(images) => change({ images }, "images")}
              />
            </Section>
          </div>

          <Section title="Preços e tamanhos">
            <div className="mb-6 grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="p-price" className="label">
                  Preço-base
                </label>
                <MoneyInput
                  id="p-price"
                  name="price"
                  placeholder="0,00"
                  aria-invalid={Boolean(errors.price)}
                  aria-describedby="p-price-e"
                  value={draft.price}
                  onValue={(price) => change({ price }, "price")}
                />
                <Problem id="p-price-e" text={errors.price} />
              </div>
              <div>
                <label htmlFor="p-old" className="label">
                  Preço anterior
                </label>
                <MoneyInput
                  id="p-old"
                  name="oldPrice"
                  placeholder="Opcional"
                  aria-invalid={Boolean(errors.oldPrice)}
                  aria-describedby="p-old-e"
                  value={draft.oldPrice}
                  onValue={(oldPrice) => change({ oldPrice }, "oldPrice")}
                />
                <Problem id="p-old-e" text={errors.oldPrice} />
                {!errors.oldPrice && old <= base && (
                  <p className="hint text-amber-300">Não é maior que o preço-base.</p>
                )}
              </div>
              <div>
                <p className="label">Atacado calculado</p>
                <p className="flex min-h-11 items-center text-lg tabular-nums lg:min-h-10">
                  {!rules.data
                    ? "—"
                    : !rules.data.enabled
                      ? "Desligado"
                      : wholesale === null
                        ? "Fora do atacado"
                        : money(wholesale / 100)}
                </p>
              </div>
            </div>

            {!saved && (
              <div role="radiogroup" aria-label="Tipo de grade" className="mb-5 flex flex-wrap gap-2">
                {[
                  { single: false, label: "Tamanhos PP a GG" },
                  { single: true, label: "Tamanho único (acessório)" },
                ].map((option) => (
                  <button
                    key={option.label}
                    type="button"
                    role="radio"
                    aria-checked={draft.singleSize === option.single}
                    onClick={() =>
                      change({ singleSize: option.single, sizes: option.single ? {} : fullGrid() })
                    }
                    className="chip"
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            )}

            {hasGrid ? (
              <SizeGrid
                saved={saved}
                draft={draft}
                errors={errors}
                onChange={(sizes) =>
                  change(
                    { sizes },
                    ...Object.keys(errors).filter((key) => /^(price|stock)-/.test(key)),
                  )
                }
              />
            ) : (
              <div className="flex flex-wrap items-end gap-4">
                <div className="w-full sm:w-48">
                  <label htmlFor="p-stock" className="label">
                    Estoque físico
                  </label>
                  <input
                    id="p-stock"
                    name="stock"
                    inputMode="numeric"
                    autoComplete="off"
                    className="input tabular-nums"
                    aria-invalid={Boolean(errors.stock)}
                    aria-describedby="p-stock-e"
                    value={draft.stock}
                    onFocus={(event) => event.target.select()}
                    onChange={(event) => change({ stock: event.target.value }, "stock")}
                  />
                  <Problem id="p-stock-e" text={errors.stock} />
                </div>
                {saved && (
                  <>
                    <p className="pb-2.5 text-sm text-[var(--muted2)]">
                      Reservado {saved.reservedStock ?? 0} · Livre{" "}
                      {Math.max(0, saved.stock - (saved.reservedStock ?? 0))}
                    </p>
                    <button
                      type="button"
                      className="btn"
                      onClick={() => change({ sizes: fullGrid(), singleSize: false }, "stock")}
                    >
                      Trocar por grade PP a GG
                    </button>
                  </>
                )}
              </div>
            )}
          </Section>
        </div>

        <div className="min-w-0 space-y-5 2xl:sticky 2xl:top-6">
          <Section title="Coleções">
            <CollectionField
              collections={collections.data}
              error={collections.error}
              selected={picked?.ids ?? current}
              onChange={(ids) => setPicked({ base: picked?.base ?? current, ids })}
              onRetry={() => void collections.refresh()}
            />
          </Section>

          <Section title="Configurações comerciais">
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-1">
              <Switch
                label="À venda na loja"
                checked={draft.active}
                onChange={(active) => change({ active })}
              >
                <span className="font-medium">À venda na loja</span>
                <span className="block text-[13px] text-[var(--muted2)]">
                  Desligado, o produto some da loja.
                </span>
              </Switch>
              <Switch
                label="Participa do atacado"
                checked={draft.wholesaleEnabled}
                onChange={(wholesaleEnabled) => change({ wholesaleEnabled })}
              >
                <span className="font-medium">Participa do atacado</span>
                <span className="block text-[13px] text-[var(--muted2)]">
                  {rules.data?.enabled
                    ? `${money(rules.data.wholesaleDiscountCents / 100)} a menos por peça, a partir de ${rules.data.wholesaleMinPieces} peças.`
                    : "O atacado está desligado nas configurações."}
                </span>
              </Switch>
            </div>
            {saved && (
              <button type="button" onClick={() => void remove()} className="btn btn-danger mt-5">
                <Trash2 size={16} aria-hidden />
                Excluir produto
              </button>
            )}
          </Section>
        </div>
      </fieldset>

      {failure && (
        <div
          ref={notice}
          role="alert"
          className="flex flex-col gap-3 rounded-xl border border-red-400/40 bg-red-400/10 p-4 text-sm sm:flex-row sm:items-center"
        >
          <p className="flex-1 break-words text-red-200">{failure}</p>
          {saved && (
            <button type="button" onClick={() => void reload()} className="btn">
              Abrir dados atuais
            </button>
          )}
        </div>
      )}

      <div
        data-action-bar
        className="safe-bottom sticky bottom-0 z-20 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--line)] bg-[var(--bg)] px-4 pt-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
      >
        <p aria-live="polite" className="mr-auto flex items-center gap-2 text-sm text-[var(--muted)]">
          {count > 0 ? (
            <span className="text-red-300">
              {count === 1 ? "1 campo precisa de atenção" : `${count} campos precisam de atenção`}
            </span>
          ) : dirty ? (
            <>
              <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--gold)]" />
              Alterações não salvas
            </>
          ) : saved ? (
            "Tudo salvo"
          ) : null}
        </p>
        {saved && dirty && (
          <button
            type="button"
            disabled={saving}
            onClick={() => {
              setDraft(draftFrom(saved));
              setPicked(null);
              setErrors({});
              setFailure(null);
            }}
            className="btn btn-quiet"
          >
            Desfazer
          </button>
        )}
        <button
          type="submit"
          disabled={saving || uploading || (saved !== null && !dirty)}
          className="btn btn-primary min-w-32"
        >
          {(saving || uploading) && <Loader2 size={16} aria-hidden className="animate-spin" />}
          {saving ? "Salvando..." : uploading ? "Enviando fotos..." : saved ? "Salvar" : "Cadastrar"}
        </button>
      </div>
    </form>
  );
}
