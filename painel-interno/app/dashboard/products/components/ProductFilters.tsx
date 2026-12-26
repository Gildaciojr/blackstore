"use client";

import { useState } from "react";
import { LayoutGrid, List, SlidersHorizontal } from "lucide-react";
import SearchInput from "@/components/ui/SearchInput";
import { DEFAULT_FILTERS, type Filters } from "../catalog";
import type { Category } from "../types/types";

type Props = {
  filters: Filters;
  categories: Category[];
  onChange: (next: Partial<Filters>) => void;
};

const SITUACAO: [Filters["situacao"], string][] = [
  ["", "Todas as situações"],
  ["ativo", "À venda"],
  ["inativo", "Fora da loja"],
];
const ATACADO: [Filters["atacado"], string][] = [
  ["", "Varejo e atacado"],
  ["sim", "Participa do atacado"],
  ["nao", "Só varejo"],
];
const ESTOQUE: [Filters["estoque"], string][] = [
  ["", "Qualquer estoque"],
  ["com", "Com estoque livre"],
  ["baixo", "Estoque baixo (até 3)"],
  ["sem", "Sem estoque livre"],
];
const ORDEM: [Filters["ordem"], string][] = [
  ["recentes", "Mais recentes"],
  ["antigos", "Mais antigos"],
  ["nome", "Nome de A a Z"],
  ["nome-desc", "Nome de Z a A"],
  ["menor-preco", "Menor preço"],
  ["maior-preco", "Maior preço"],
];

function Select<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
}) {
  return (
    <select
      aria-label={label}
      className={`input lg:!w-auto ${value && label !== "Ordenar" ? "!border-[var(--gold)]/60" : ""}`}
      value={value}
      onChange={(event) => {
        const next = options.find(([option]) => option === event.target.value);
        if (next) onChange(next[0]);
      }}
    >
      {options.map(([option, text]) => (
        <option key={option} value={option}>
          {text}
        </option>
      ))}
    </select>
  );
}

export default function ProductFilters({ filters, categories, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const active = [filters.categoria, filters.situacao, filters.atacado, filters.estoque].filter(
    Boolean,
  ).length;

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <SearchInput
          value={filters.q}
          onChange={(q) => onChange({ q })}
          placeholder="Buscar por nome"
          className="lg:max-w-md"
        />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="btn shrink-0 lg:!hidden"
        >
          <SlidersHorizontal size={16} aria-hidden />
          Filtros
          {active > 0 && (
            <span className="rounded bg-[var(--gold)] px-1.5 text-xs font-semibold text-black">
              {active}
            </span>
          )}
        </button>
        <div role="group" aria-label="Visualização" className="ml-auto hidden gap-1 lg:flex">
          <button
            type="button"
            aria-pressed={filters.ver === "tabela"}
            aria-label="Ver em tabela"
            title="Tabela"
            onClick={() => onChange({ ver: "tabela" })}
            className="chip !px-2.5"
          >
            <List size={18} aria-hidden />
          </button>
          <button
            type="button"
            aria-pressed={filters.ver === "cartoes"}
            aria-label="Ver em cartões"
            title="Cartões"
            onClick={() => onChange({ ver: "cartoes" })}
            className="chip !px-2.5"
          >
            <LayoutGrid size={18} aria-hidden />
          </button>
        </div>
      </div>
      <div className={`${open ? "grid" : "hidden"} gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap`}>
        <Select
          label="Categoria"
          value={filters.categoria}
          options={[
            ["", "Todas as categorias"],
            ...categories.map((category): [string, string] => [category.id, category.name]),
          ]}
          onChange={(categoria) => onChange({ categoria })}
        />
        <Select label="Situação" value={filters.situacao} options={SITUACAO} onChange={(situacao) => onChange({ situacao })} />
        <Select label="Atacado" value={filters.atacado} options={ATACADO} onChange={(atacado) => onChange({ atacado })} />
        <Select label="Estoque" value={filters.estoque} options={ESTOQUE} onChange={(estoque) => onChange({ estoque })} />
        <Select label="Ordenar" value={filters.ordem} options={ORDEM} onChange={(ordem) => onChange({ ordem })} />
        {(active > 0 || filters.q) && (
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_FILTERS, ver: filters.ver, ordem: filters.ordem })}
            className="btn btn-quiet"
          >
            Limpar filtros
          </button>
        )}
      </div>
    </div>
  );
}
