"use client";

import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ImagePlus, Loader2, Star, X } from "lucide-react";
import Thumb from "@/components/ui/Thumb";
import { uploadProductImage } from "@/lib/api";

const TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BYTES = 5 * 1024 * 1024;

type Props = {
  images: string[];
  error?: string;
  onAdd: (url: string) => void;
  onChange: (images: string[]) => void;
  onBusy: (busy: boolean) => void;
};

/** A primeira foto é a principal: aparece no catálogo, na sacola e nos pedidos. */
export default function PhotoManager({ images, error, onAdd, onChange, onBusy }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [over, setOver] = useState(false);

  async function send(files: File[]) {
    // Arrastar arquivos não é barrado pelo formulário desligado durante a gravação.
    if (files.length === 0 || progress || input.current?.matches(":disabled")) return;
    const problems: string[] = [];
    const valid = files.filter((file) => {
      if (!TYPES.includes(file.type)) {
        problems.push(`${file.name}: use JPG, PNG ou WEBP.`);
        return false;
      }
      if (file.size > MAX_BYTES) {
        problems.push(`${file.name}: passa do limite de 5 MB.`);
        return false;
      }
      return true;
    });
    setFailures(problems);
    if (valid.length > 0) {
      onBusy(true);
      // Uma de cada vez, para manter a ordem escolhida.
      for (const [index, file] of valid.entries()) {
        setProgress({ done: index, total: valid.length });
        try {
          onAdd(await uploadProductImage(file));
        } catch (failure) {
          const reason = failure instanceof Error ? failure.message : "não foi enviada.";
          setFailures((current) => [...current, `${file.name}: ${reason}`]);
        }
      }
      setProgress(null);
      onBusy(false);
    }
    if (input.current) input.current.value = "";
  }

  function move(index: number, to: number) {
    const next = [...images];
    const [item] = next.splice(index, 1);
    next.splice(to, 0, item);
    onChange(next);
  }

  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {images.map((url, index) => (
          <li key={url} className="overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg-2)]">
            <div className="relative">
              <Thumb src={url} alt={`Foto ${index + 1} do produto`} size={320} className="aspect-[4/5] w-full !rounded-none" />
              {index === 0 && (
                <span className="absolute left-2 top-2 rounded-md bg-[var(--gold)] px-2 py-0.5 text-xs font-semibold text-black">
                  Principal
                </span>
              )}
            </div>
            <div className="flex justify-between">
              <button
                type="button"
                className="icon-btn"
                disabled={index === 0}
                aria-label={`Mover a foto ${index + 1} para antes`}
                title="Mover para antes"
                onClick={() => move(index, index - 1)}
              >
                <ArrowLeft size={16} aria-hidden />
              </button>
              <button
                type="button"
                className="icon-btn"
                disabled={index === 0}
                aria-label={`Tornar a foto ${index + 1} a principal`}
                title="Tornar principal"
                onClick={() => move(index, 0)}
              >
                <Star size={16} aria-hidden />
              </button>
              <button
                type="button"
                className="icon-btn hidden sm:inline-flex"
                disabled={index === images.length - 1}
                aria-label={`Mover a foto ${index + 1} para depois`}
                title="Mover para depois"
                onClick={() => move(index, index + 1)}
              >
                <ArrowRight size={16} aria-hidden />
              </button>
              <button
                type="button"
                className="icon-btn hover:!text-red-300"
                aria-label={`Remover a foto ${index + 1}`}
                title="Remover"
                onClick={() => onChange(images.filter((item) => item !== url))}
              >
                <X size={17} aria-hidden />
              </button>
            </div>
          </li>
        ))}
        <li>
          <label
            onDragOver={(event) => {
              event.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setOver(false);
              void send([...event.dataTransfer.files]);
            }}
            className={`flex h-full min-h-44 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-center text-sm transition-colors focus-within:border-[var(--gold)] ${
              over ? "border-[var(--gold)] bg-[var(--gold-soft)]" : "border-[var(--line-2)] hover:border-white/40"
            }`}
          >
            <input
              ref={input}
              type="file"
              multiple
              accept={TYPES.join(",")}
              disabled={progress !== null}
              className="sr-only"
              onChange={(event) => void send([...(event.target.files ?? [])])}
            />
            {progress ? (
              <>
                <Loader2 size={22} aria-hidden className="animate-spin text-[var(--gold)]" />
                <span role="status">
                  Enviando {progress.done + 1} de {progress.total}
                </span>
              </>
            ) : (
              <>
                <ImagePlus size={22} aria-hidden strokeWidth={1.5} className="text-[var(--gold)]" />
                <span className="font-medium">Adicionar fotos</span>
                <span className="text-xs text-[var(--muted2)]">JPG, PNG ou WEBP, até 5 MB</span>
              </>
            )}
          </label>
        </li>
      </ul>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {failures.length > 0 && (
        <ul role="alert" className="field-error space-y-1">
          {failures.map((text) => (
            <li key={text} className="break-words">
              {text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
