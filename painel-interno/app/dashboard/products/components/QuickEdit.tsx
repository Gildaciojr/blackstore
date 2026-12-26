"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Loader2 } from "lucide-react";
import Dialog from "@/components/ui/Dialog";
import { ask, notify } from "@/components/ui/feedback";
import MoneyInput from "@/components/ui/MoneyInput";
import Switch from "@/components/ui/Switch";
import { draftFrom, type DraftErrors, isDirty, sizesOf, validate } from "../draft";
import { handoff, LIST_PATH } from "../session";
import type { Product } from "../types/types";
import SizeGrid from "./SizeGrid";
import { saveMessage, useProductSave } from "./useProductSave";

/** Preço, estoque e situação sem sair da lista. Grava pelas mesmas regras da edição completa. */
export default function QuickEdit({
  product,
  onClose,
  onOpenFull,
}: {
  product: Product;
  onClose: () => void;
  onOpenFull: (product: Product) => void;
}) {
  const [saved] = useState(product);
  const [draft, setDraft] = useState(() => draftFrom(product));
  const [errors, setErrors] = useState<DraftErrors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const { save, saving } = useProductSave();
  const dirty = isDirty(draft, draftFrom(saved));

  // Recarregar ou fechar a aba com algo digitado, ou gravando, pede confirmação.
  useEffect(() => {
    if (!dirty && !saving) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saving]);

  function openFull(event: React.MouseEvent) {
    if (saving) {
      event.preventDefault();
      return;
    }
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    handoff.current = dirty ? { saved, draft } : null;
    onOpenFull(product);
  }

  function update(next: Partial<typeof draft>) {
    setDraft((current) => ({ ...current, ...next }));
    setErrors({});
  }

  async function close() {
    if (saving) {
      notify("Aguarde a gravação terminar.");
      return;
    }
    if (
      dirty &&
      !(await ask({
        title: "Fechar sem salvar?",
        description: "As alterações desta edição rápida serão perdidas.",
        confirmText: "Descartar alterações",
        cancelText: "Continuar editando",
      }))
    ) {
      return;
    }
    onClose();
  }

  async function submit() {
    if (saving) return;
    const found = validate(draft, saved);
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length > 0) return;
    try {
      const result = await save(draft, saved);
      if (!result) return;
      notify(
        result.recovered
          ? `A resposta se perdeu, mas conferimos: ${result.product.name} foi atualizado.`
          : `${result.product.name} foi atualizado.`,
      );
      onClose();
    } catch (error) {
      setFailure(saveMessage(error));
    }
  }

  const other = errors.name ?? errors.categoryId ?? errors.images;

  return (
    <Dialog
      open
      variant="side"
      width="sm:max-w-xl"
      title={product.name}
      description="Edição rápida"
      onClose={() => void close()}
      footer={
        <>
          <Link
            href={`${LIST_PATH}/${product.id}`}
            onClick={openFull}
            aria-disabled={saving}
            className="btn btn-quiet mr-auto !px-2"
          >
            Edição completa
            <ArrowUpRight size={15} aria-hidden />
          </Link>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving || !dirty}
            className="btn btn-primary min-w-28"
          >
            {saving && <Loader2 size={16} aria-hidden className="animate-spin" />}
            {saving ? "Salvando..." : "Salvar"}
          </button>
        </>
      }
    >
      <fieldset disabled={saving} className="min-w-0 space-y-6">
        {(failure || other) && (
          <p role="alert" className="rounded-xl border border-red-400/40 bg-red-400/10 p-3 text-sm text-red-200">
            {failure ?? other}
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="q-price" className="label">
              Preço-base
            </label>
            <MoneyInput
              id="q-price"
              aria-invalid={Boolean(errors.price)}
              value={draft.price}
              onValue={(price) => update({ price })}
            />
            {errors.price && <p className="field-error">{errors.price}</p>}
          </div>
          <div className="flex flex-col justify-end">
            <Switch label="À venda na loja" checked={draft.active} onChange={(active) => update({ active })}>
              À venda na loja
            </Switch>
            <Switch
              label="Participa do atacado"
              checked={draft.wholesaleEnabled}
              onChange={(wholesaleEnabled) => update({ wholesaleEnabled })}
            >
              Participa do atacado
            </Switch>
          </div>
        </div>
        {sizesOf(draft).length > 0 ? (
          <SizeGrid
            saved={saved}
            draft={draft}
            errors={errors}
            onChange={(sizes) => update({ sizes })}
          />
        ) : (
          <div className="max-w-48">
            <label htmlFor="q-stock" className="label">
              Estoque físico
            </label>
            <input
              id="q-stock"
              inputMode="numeric"
              autoComplete="off"
              className="input tabular-nums"
              aria-invalid={Boolean(errors.stock)}
              value={draft.stock}
              onFocus={(event) => event.target.select()}
              onChange={(event) => update({ stock: event.target.value })}
            />
            {errors.stock ? (
              <p className="field-error">{errors.stock}</p>
            ) : (
              <p className="hint">Reservado {saved.reservedStock ?? 0}</p>
            )}
          </div>
        )}
      </fieldset>
    </Dialog>
  );
}
