"use client";

import { Pencil, Trash2 } from "lucide-react";
import { money } from "@/lib/commerce";
import { ShippingRate } from "../types/types";

type Props = {
  data: ShippingRate[];
  onEdit: (item: ShippingRate) => void;
  onDelete: (item: ShippingRate) => void;
};

export default function ShippingTable({ data, onEdit, onDelete }: Props) {
  return (
    <ul className="card divide-y divide-[var(--line)]">
      {data.map((s) => (
        <li key={s.id} className="flex items-center gap-2 py-2.5 pl-4 pr-2 sm:pl-5">
          <div className="grid min-w-0 flex-1 gap-x-6 gap-y-0.5 text-sm md:grid-cols-[1.4fr_1fr_1fr_1fr] md:items-center">
            <p className="break-words font-medium">
              {s.name}
              <span className="block text-[13px] font-normal text-[var(--muted2)]">{s.method}</span>
            </p>
            <p className="font-medium tabular-nums">{money(s.price)}</p>
            <p className="text-[var(--muted)]">
              {s.minDays} a {s.maxDays} dias
            </p>
            <p className="text-[var(--muted2)]">
              {s.cepPrefix ? `CEP começando em ${s.cepPrefix}` : "Todos os CEPs"}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onEdit(s)}
            aria-label={`Editar ${s.name}`}
            title="Editar"
            className="icon-btn"
          >
            <Pencil size={17} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => onDelete(s)}
            aria-label={`Excluir ${s.name}`}
            title="Excluir"
            className="icon-btn hover:!text-red-300"
          >
            <Trash2 size={17} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
}
