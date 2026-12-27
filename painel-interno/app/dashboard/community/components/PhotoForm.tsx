"use client";

import { type DragEvent, useEffect, useId, useRef, useState } from "react";
import { Camera, ImagePlus, LoaderCircle } from "lucide-react";
import { isUnknown } from "@/app/dashboard/products/outcome";
import Dialog from "@/components/ui/Dialog";
import { ask } from "@/components/ui/feedback";
import Switch from "@/components/ui/Switch";
import { apiFetch } from "@/lib/api";
import { PICKER_TYPES, preparePhoto, sendPhoto } from "@/lib/photo";
import { useMedia } from "@/lib/useMedia";
import {
  cleanInstagram,
  cleanName,
  type CommunityPhoto,
  instagramError,
  leavingText,
  MAX_NAME,
  nameError,
  type Summary,
} from "../community";
import PrivatePhoto from "./PrivatePhoto";
import ProductChoice, { type ChosenProduct } from "./ProductChoice";

type Props = {
  /** Foto publicada em edição; nula para adicionar uma nova. */
  photo: CommunityPhoto | null;
  consent: Summary["consent"];
  onClose: () => void;
  home: Summary["home"];
  onSaved: (photo: CommunityPhoto) => void;
};

type Picked = { blob: Blob; url: string; /** Repetir o envio não publica duas fotos. */ key: string };
type Errors = Partial<Record<"file" | "name" | "instagram" | "consent" | "form", string>>;

export default function PhotoForm({ photo, consent, home, onClose, onSaved }: Props) {
  const id = useId();
  const [picked, setPicked] = useState<Picked | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [name, setName] = useState(photo?.publicName ?? "");
  const [instagram, setInstagram] = useState(photo?.instagram ?? "");
  const [product, setProduct] = useState<ChosenProduct | null>(photo?.product ?? null);
  const [featured, setFeatured] = useState(false);
  /** O nome e o Instagram que estavam à vista quando a autorização foi confirmada. */
  const [confirmed, setConfirmed] = useState<{ name: string; instagram: string } | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const touch = useMedia("(pointer: coarse)");

  /** Travas imediatas: o segundo toque chega antes de o botão aparecer desligado. */
  const running = useRef(false);
  const choice = useRef(0);
  const open = useRef(true);
  const preview = useRef<string | null>(null);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
      if (preview.current) URL.revokeObjectURL(preview.current);
      preview.current = null;
    };
  }, []);

  const cleaned = { name: cleanName(name), instagram: cleanInstagram(instagram) };
  /** Na edição, só um nome ou Instagram novo precisa de outra confirmação. */
  const exposes =
    photo === null ||
    (cleaned.name !== "" && cleaned.name !== photo.publicName) ||
    (cleaned.instagram !== "" && cleaned.instagram !== photo.instagram);
  // Trocar um dado depois de confirmar desfaz a confirmação; apagá-lo, não.
  const agreed =
    confirmed !== null &&
    (["name", "instagram"] as const).every(
      (field) => cleaned[field] === "" || cleaned[field] === confirmed[field],
    );
  const outdated = confirmed !== null && !agreed;
  const changed = photo
    ? cleaned.name !== (photo.publicName ?? "") ||
      cleaned.instagram !== (photo.instagram ?? "") ||
      (product?.id ?? null) !== (photo.product?.id ?? null)
    : picked !== null || cleaned.name !== "" || cleaned.instagram !== "" || product !== null;

  async function choose(file: File | undefined) {
    if (!file || running.current) return;
    const turn = ++choice.current;
    setPreparing(true);
    setErrors((current) => ({ ...current, file: undefined, form: undefined }));
    try {
      const blob = await preparePhoto(file);
      // Outra foto foi escolhida enquanto esta era preparada, ou a janela fechou.
      if (turn !== choice.current || !open.current) return;
      if (preview.current) URL.revokeObjectURL(preview.current);
      preview.current = URL.createObjectURL(blob);
      setPicked({ blob, url: preview.current, key: crypto.randomUUID() });
      // A confirmação vale para a foto que estava à vista.
      setConfirmed(null);
    } catch (failure) {
      if (turn !== choice.current || !open.current) return;
      setErrors((current) => ({
        ...current,
        file: failure instanceof Error ? failure.message : "Não foi possível abrir a foto.",
      }));
    } finally {
      if (turn === choice.current && open.current) setPreparing(false);
    }
  }

  /** O aviso de um campo sai assim que ele muda; o próximo salvar confere de novo. */
  const clear = (field: keyof Errors) =>
    setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));

  function drop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    void choose(event.dataTransfer.files[0]);
  }

  async function close() {
    if (running.current) return;
    if (
      changed &&
      !(await ask({
        title: photo ? "Descartar as alterações?" : "Descartar esta fotografia?",
        description: photo ? "Os dados continuam como estavam." : "Ela ainda não foi publicada.",
        confirmText: "Descartar",
        cancelText: "Continuar editando",
      }))
    ) {
      return;
    }
    // Um envio pode ter começado com a pergunta aberta.
    if (!running.current) onClose();
  }

  async function save() {
    if (running.current || preparing) return;
    const found: Errors = {
      file: photo || picked ? undefined : (errors.file ?? "Escolha uma fotografia."),
      name: nameError(cleaned.name) ?? undefined,
      instagram: instagramError(cleaned.instagram) ?? undefined,
      consent: exposes && !agreed ? "Marque a confirmação para continuar." : undefined,
    };
    setErrors(found);
    const first = (["file", "name", "instagram", "consent"] as const).find((field) => found[field]);
    if (first) {
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }

    running.current = true;
    setSaving(true);
    setProgress(0);
    try {
      let saved: CommunityPhoto | null = null;
      if (photo) {
        saved = await apiFetch<CommunityPhoto>(`/admin/community/photos/${photo.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: cleaned.name || null,
            instagram: cleaned.instagram || null,
            ...(photo.origin === "ADMIN" && { productId: product?.id ?? null }),
            ...(exposes && { consentVersion: consent.version }),
          }),
        });
      } else if (picked) {
        saved = await sendPhoto<CommunityPhoto>(
          "/admin/community/photos",
          picked.blob,
          {
            submissionKey: picked.key,
            consent: "true",
            consentVersion: consent.version,
            name: cleaned.name,
            instagram: cleaned.instagram,
            productId: product?.id ?? "",
            featured: String(featured),
          },
          (fraction) => open.current && setProgress(fraction),
        );
      }
      if (open.current && saved) onSaved(saved);
    } catch (failure) {
      if (!open.current) return;
      setErrors({
        form: isUnknown(failure)
          ? "A resposta não chegou. Toque em salvar de novo: a repetição é reconhecida e nada fica duplicado."
          : failure instanceof Error
            ? failure.message
            : "Não foi possível salvar.",
      });
    } finally {
      running.current = false;
      if (open.current) setSaving(false);
    }
  }

  const describe = (field: keyof Errors, hint?: boolean) =>
    [errors[field] && `${id}-${field}-erro`, hint && `${id}-${field}-ajuda`].filter(Boolean).join(" ") ||
    undefined;
  const alert = (field: keyof Errors) =>
    errors[field] && (
      <p id={`${id}-${field}-erro`} role="alert" className="field-error">
        {errors[field]}
      </p>
    );

  return (
    <Dialog
      open
      onClose={() => void close()}
      title={photo ? "Editar dados da foto" : "Adicionar fotografia"}
      description={
        photo ? "A mudança aparece na loja assim que for salva." : "Ela entra na Comunidade assim que for salva."
      }
      width="sm:max-w-4xl"
      footer={
        <>
          {errors.form && (
            <p role="alert" className="field-error !mt-0 w-full text-right">
              {errors.form}
            </p>
          )}
          <button type="button" disabled={saving} onClick={() => void close()} className="btn">
            Cancelar
          </button>
          <button
            type="button"
            disabled={saving || preparing || (photo !== null && !changed)}
            onClick={() => void save()}
            className="btn btn-primary"
          >
            {saving
              ? photo || progress >= 1
                ? "Salvando..."
                : `Enviando ${Math.round(progress * 100)}%`
              : photo
                ? "Salvar"
                : "Salvar e publicar"}
          </button>
        </>
      }
    >
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] md:gap-8">
        <div>
          {photo ? (
            <PrivatePhoto
              id={photo.id}
              size="large"
              alt="Foto em edição"
              available={photo.hasImage}
              className="h-56 w-full rounded-xl md:h-auto md:aspect-[4/5]"
            />
          ) : (
            <>
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={drop}
                aria-busy={preparing}
                className={`relative flex h-64 w-full items-center justify-center overflow-hidden rounded-xl border border-dashed bg-[var(--surface-2)] md:h-auto md:aspect-[4/5] ${
                  dragging ? "border-[var(--gold)]" : errors.file ? "border-red-400" : "border-[var(--line-2)]"
                }`}
              >
                {picked ? (
                  // Endereço local da foto escolhida: nada a redimensionar no servidor.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={picked.url} alt="Prévia da fotografia" className="h-full w-full object-contain" />
                ) : (
                  !preparing && (
                    <span className="flex flex-col items-center gap-2 p-5 text-center text-sm text-[var(--muted2)]">
                      <ImagePlus size={26} strokeWidth={1.5} aria-hidden className="text-[var(--gold)]" />
                      A prévia aparece aqui
                    </span>
                  )
                )}
                {preparing && (
                  <span
                    role="status"
                    className="absolute inset-0 flex items-center justify-center gap-2 bg-black/70 text-sm"
                  >
                    <LoaderCircle size={18} aria-hidden className="animate-spin" /> Preparando a foto
                  </span>
                )}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <FileButton
                  id={`${id}-file`}
                  icon={ImagePlus}
                  label={picked ? "Trocar foto" : "Escolher foto"}
                  disabled={saving}
                  describedBy={describe("file", true)}
                  onPick={(file) => void choose(file)}
                />
                {touch && (
                  <FileButton
                    icon={Camera}
                    label="Usar a câmera"
                    camera
                    disabled={saving}
                    onPick={(file) => void choose(file)}
                  />
                )}
              </div>
              <p id={`${id}-file-ajuda`} className="hint">
                JPEG, PNG ou WebP. A localização gravada pela câmera é removida.
              </p>
              {alert("file")}
            </>
          )}
        </div>

        <div className="space-y-5">
          <div>
            <label htmlFor={`${id}-name`} className="label">
              Nome da cliente (opcional)
            </label>
            <input
              id={`${id}-name`}
              value={name}
              maxLength={MAX_NAME}
              disabled={saving}
              autoComplete="off"
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={describe("name")}
              onChange={(event) => {
                setName(event.target.value);
                clear("name");
              }}
              className="input"
            />
            {alert("name")}
          </div>
          <div>
            <label htmlFor={`${id}-instagram`} className="label">
              Instagram da cliente (opcional)
            </label>
            <div className="relative">
              <span
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/50"
              >
                @
              </span>
              <input
                id={`${id}-instagram`}
                value={instagram}
                maxLength={60}
                disabled={saving}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="usuario"
                aria-invalid={errors.instagram ? true : undefined}
                aria-describedby={describe("instagram")}
                onChange={(event) => {
                  setInstagram(event.target.value);
                  clear("instagram");
                }}
                // O @ já está desenhado no campo: colado junto, ele não se repete.
                onBlur={() => setInstagram(cleaned.instagram)}
                className="input !pl-8"
              />
            </div>
            {alert("instagram")}
          </div>
          {photo?.origin === "CUSTOMER" ? (
            <div className="text-sm">
              <p className="label">Produto</p>
              <p className="break-words">{photo.product?.name}</p>
              <p className="hint">É o da compra verificada e não pode ser trocado.</p>
            </div>
          ) : (
            <div>
              <p className="label">Produto utilizado (opcional)</p>
              <ProductChoice value={product} disabled={saving} onChange={setProduct} />
              <p className="hint">Aparece na foto, com o botão de compra, enquanto estiver à venda.</p>
            </div>
          )}
          {!photo && (
            <Switch checked={featured} disabled={saving} onChange={setFeatured} label="Destacar fotografia">
              Destacar: aparece antes das demais
            </Switch>
          )}
          {!photo && home.featured >= home.limit && (
            <p role="status" className="!mt-2 rounded-xl border border-yellow-300/40 p-4 text-sm leading-relaxed">
              {featured
                ? `Com o destaque, esta foto entra na Home. ${leavingText(home)}`
                : `As ${home.limit} posições da Home estão com fotos destacadas. Sem destaque, esta foto será publicada, mas não aparecerá na Home. Ligue Destacar para mostrá-la.`}
            </p>
          )}
          {exposes && (
            <div>
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm leading-relaxed ${
                  errors.consent ? "border-red-400" : "border-[var(--line-2)]"
                }`}
              >
                <input
                  id={`${id}-consent`}
                  type="checkbox"
                  checked={agreed}
                  disabled={saving}
                  aria-invalid={errors.consent ? true : undefined}
                  aria-describedby={describe("consent")}
                  onChange={(event) => {
                    setConfirmed(event.target.checked ? cleaned : null);
                    clear("consent");
                  }}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--gold)]"
                />
                <span className="text-[var(--muted)]">{consent.text}</span>
              </label>
              {outdated && !errors.consent && (
                <p role="status" className="mt-1.5 text-[12.5px] text-yellow-300">
                  O nome ou o Instagram mudou. Confirme a autorização de novo.
                </p>
              )}
              {alert("consent")}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function FileButton({
  id,
  icon: Icon,
  label,
  camera = false,
  disabled,
  describedBy,
  onPick,
}: {
  id?: string;
  icon: typeof Camera;
  label: string;
  camera?: boolean;
  disabled: boolean;
  describedBy?: string;
  onPick: (file: File | undefined) => void;
}) {
  return (
    <label className="btn relative flex-1 cursor-pointer has-[:disabled]:opacity-50 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--gold)]">
      <Icon size={17} aria-hidden />
      {label}
      <input
        id={id}
        type="file"
        accept={PICKER_TYPES}
        capture={camera ? "environment" : undefined}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(event) => {
          onPick(event.target.files?.[0]);
          // Escolher o mesmo arquivo de novo também precisa avisar.
          event.target.value = "";
        }}
        className="sr-only"
      />
    </label>
  );
}
