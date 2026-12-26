"use client";

import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Check, Loader2, X } from "lucide-react";
import { ask } from "@/components/ui/feedback";
import PageHeader from "@/components/ui/PageHeader";
import SearchInput from "@/components/ui/SearchInput";
import { LoadError, RowsSkeleton } from "@/components/ui/states";
import Thumb from "@/components/ui/Thumb";
import { apiFetch } from "@/lib/api";
import { Product } from "../products/types/types";

type SectionType = "HERO" | "LAUNCHES" | "PROMOTIONS";

const SECTIONS: [SectionType, string][] = [
  ["HERO", "Destaque principal"],
  ["LAUNCHES", "Lançamentos"],
  ["PROMOTIONS", "Promoções"],
];

type SelectedItem = {
  productId: string;
  position: number;
};

type HomeSectionItem = {
  position: number;
  product: Product;
};

type HomeResponse = {
  hero: HomeSectionItem[];
  launches: HomeSectionItem[];
  promotions: HomeSectionItem[];
};

export default function HomeSectionsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

  const [section, setSection] = useState<SectionType>("HERO");

  const [selected, setSelected] = useState<SelectedItem[]>([]);
  const [saving, setSaving] = useState(false);

  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState("");

  async function loadData(): Promise<void> {
    setLoading(true);
    setFailure(null);

    try {
      const [productsData, homeData] = await Promise.all([
        apiFetch<Product[]>("/products"),
        apiFetch<HomeResponse>("/home"),
      ]);

      setProducts(productsData);

      let currentSection: HomeSectionItem[] = [];

      if (section === "HERO") {
        currentSection = homeData.hero;
      } else if (section === "LAUNCHES") {
        currentSection = homeData.launches;
      } else if (section === "PROMOTIONS") {
        currentSection = homeData.promotions;
      }

      if (currentSection && currentSection.length > 0) {
        setSelected(
          currentSection.map((item) => ({
            productId: item.product.id,
            position: item.position,
          })),
        );
      } else {
        setSelected([]);
      }
      setDirty(false);
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "falha na leitura");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    queueMicrotask(() => void loadData());
    // A leitura depende só da seção escolhida.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section]);

  /** Trocar de seção recarrega a ordem gravada: o que não foi salvo se perde. */
  async function changeSection(next: SectionType) {
    if (next === section) return;
    if (
      dirty &&
      !(await ask({
        title: "Trocar de seção sem salvar?",
        description: "A nova ordem desta seção ainda não foi salva.",
        confirmText: "Descartar alterações",
        cancelText: "Continuar aqui",
      }))
    ) {
      return;
    }
    setMessage(null);
    setErrorMessage(null);
    setSection(next);
  }

  function toggleProduct(productId: string) {
    setDirty(true);
    setMessage(null);
    setSelected((prev) => {
      const exists = prev.find((p) => p.productId === productId);

      if (exists) {
        return prev.filter((p) => p.productId !== productId);
      }

      return [
        ...prev,
        {
          productId,
          position: prev.length + 1,
        },
      ];
    });
  }

  function moveItem(productId: string, direction: "up" | "down") {
    setDirty(true);
    setMessage(null);
    setSelected((prev) => {
      const index = prev.findIndex((p) => p.productId === productId);
      if (index === -1) return prev;

      const newArr = [...prev];

      const swapIndex = direction === "up" ? index - 1 : index + 1;

      if (swapIndex < 0 || swapIndex >= prev.length) return prev;

      [newArr[index], newArr[swapIndex]] = [newArr[swapIndex], newArr[index]];

      return newArr.map((item, i) => ({
        ...item,
        position: i + 1,
      }));
    });
  }

  async function handleSave(): Promise<void> {
    try {
      setSaving(true);
      setMessage(null);
      setErrorMessage(null);

      const payload: { productId: string; position: number }[] = selected.map(
        (item, index) => ({
          productId: item.productId,
          position: index + 1,
        }),
      );

      const response = await apiFetch<{ count: number }>(
        `/admin/home-sections/${section}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        },
      );

      if (!response || typeof response.count !== "number") {
        throw new Error("Resposta inválida do servidor");
      }

      setDirty(false);
      setMessage(`Seção salva com sucesso (${response.count} itens)`);
    } catch (error) {
      console.error("Erro ao salvar seção", {
        section,
        error,
      });

      setErrorMessage("Erro ao salvar. Verifique o servidor.");
    } finally {
      setSaving(false);
    }
  }

  const term = search.trim().toLowerCase();
  const visible = term
    ? products.filter((product) => product.name.toLowerCase().includes(term))
    : products;

  return (
    <section className="space-y-5">
      <PageHeader
        title="Curadoria da home"
        description="Toque nos produtos para incluir ou tirar e ajuste a ordem em que aparecem."
      />

      <div role="group" aria-label="Seção da home" className="flex flex-wrap gap-1.5">
        {SECTIONS.map(([type, label]) => (
          <button
            key={type}
            type="button"
            className="chip"
            aria-pressed={section === type}
            onClick={() => void changeSection(type)}
          >
            {label}
          </button>
        ))}
      </div>

      {failure && <LoadError message={failure} onRetry={() => void loadData()} />}
      {loading && <RowsSkeleton rows={4} height={110} />}

      {!loading && !failure && (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-4 max-xl:order-2">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Buscar produto"
              className="max-w-md"
            />
            <ul className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(140px,1fr))]">
              {visible.map((p) => {
                const position = selected.findIndex((s) => s.productId === p.id);
                const isSelected = position >= 0;

                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleProduct(p.id)}
                      className={`card relative block w-full overflow-hidden text-left transition-colors ${
                        isSelected ? "!border-[var(--gold)]" : "hover:!border-white/30"
                      }`}
                    >
                      <Thumb src={p.image} size={192} className="aspect-[4/5] w-full !rounded-none" />
                      {isSelected && (
                        <span className="absolute left-2 top-2 flex h-7 min-w-7 items-center justify-center rounded-md bg-[var(--gold)] px-1.5 text-sm font-semibold text-black">
                          {position + 1}
                        </span>
                      )}
                      <span className="line-clamp-2 block break-words p-2.5 text-sm leading-snug">
                        {p.name}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="card xl:sticky xl:top-6">
            <h2 className="section-title px-4 pt-4 sm:px-5">Ordem da seção</h2>
            {selected.length === 0 ? (
              <p className="px-4 py-4 text-sm text-[var(--muted2)] sm:px-5">Nenhum produto nesta seção.</p>
            ) : (
              <ol className="mt-3 max-h-[60vh] divide-y divide-[var(--line)] overflow-y-auto border-t border-[var(--line)]">
                {selected.map((item, index) => {
                  const product = products.find((p) => p.id === item.productId);

                  if (!product) return null;

                  return (
                    <li key={item.productId} className="flex items-center gap-2 py-1.5 pl-4 pr-1.5 sm:pl-5">
                      <span className="w-5 shrink-0 text-sm tabular-nums text-[var(--muted2)]">
                        {index + 1}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm">{product.name}</span>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={index === 0}
                        aria-label={`Subir ${product.name}`}
                        onClick={() => moveItem(item.productId, "up")}
                      >
                        <ArrowUp size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        disabled={index === selected.length - 1}
                        aria-label={`Descer ${product.name}`}
                        onClick={() => moveItem(item.productId, "down")}
                      >
                        <ArrowDown size={16} aria-hidden />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Tirar ${product.name}`}
                        onClick={() => toggleProduct(item.productId)}
                      >
                        <X size={16} aria-hidden />
                      </button>
                    </li>
                  );
                })}
              </ol>
            )}

            <div className="space-y-3 border-t border-[var(--line)] p-4 sm:px-5">
              {message && (
                <p role="status" className="flex items-center gap-2 text-sm text-emerald-300">
                  <Check size={16} aria-hidden />
                  {message}
                </p>
              )}
              {errorMessage && (
                <p role="alert" className="text-sm text-red-300">
                  {errorMessage}
                </p>
              )}
              {dirty && !message && (
                <p className="flex items-center gap-2 text-sm text-[var(--muted)]">
                  <span aria-hidden className="h-2 w-2 rounded-full bg-[var(--gold)]" />
                  Alterações não salvas
                </p>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="btn btn-primary w-full"
              >
                {saving && <Loader2 size={16} aria-hidden className="animate-spin" />}
                {saving ? "Salvando..." : "Salvar seção"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
