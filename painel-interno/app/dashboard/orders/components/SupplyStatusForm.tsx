"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { SUPPLY_STATUS_LABELS, SUPPLY_STATUS_OPTIONS } from "@/lib/commerce";

/** Organiza o trabalho interno: não altera produto, preço nem o que o cliente comprou. */
export default function SupplyStatusForm({
  itemId,
  status,
  onSaved,
  resolving = false,
}: {
  /** Item já separado: resta somente registrar como a pendência foi resolvida. */
  resolving?: boolean;
  itemId: string;
  status: string;
  onSaved: () => Promise<void> | void;
}) {
  const [value, setValue] = useState(resolving ? "RESOLVED" : status);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (value === "RESOLVED" && !note.trim()) {
      setMessage("Descreva como a pendência foi resolvida com o cliente.");
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      await apiFetch(`/admin/supply/items/${itemId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: value, note: note.trim() || undefined }),
      });
      setNote("");
      setMessage("Registrado.");
      await onSaved();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível registrar.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="mt-2 flex flex-wrap gap-2">
      <select
        aria-label="Situação do fornecimento"
        className="input !w-auto"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      >
        {(resolving ? (["RESOLVED"] as const) : SUPPLY_STATUS_OPTIONS).map((option) => (
          <option key={option} value={option} className="text-black">
            {SUPPLY_STATUS_LABELS[option]}
          </option>
        ))}
      </select>
      <input
        aria-label="Observação interna"
        placeholder="Observação interna"
        maxLength={500}
        className="input min-w-0 flex-1"
        value={note}
        onChange={(event) => setNote(event.target.value)}
      />
      <button
        type="submit"
        disabled={saving}
        className="rounded-full border border-white/25 px-4 py-2 text-sm disabled:opacity-50"
      >
        {saving ? "Salvando..." : "Registrar"}
      </button>
      {message && (
        <p role="status" className="w-full text-xs text-[var(--gold)]">
          {message}
        </p>
      )}
    </form>
  );
}
