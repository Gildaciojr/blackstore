"use client";

import Image from "next/image";
import Link from "next/link";
import { Camera, Check, ImagePlus, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  fetchItems,
  LIGHT_UPLOAD_BYTES,
  orderCode,
  PhotoTooLarge,
  PICKER_TYPES,
  preparePhoto,
  submitPhoto,
  UploadInterrupted,
  type MyCommunity,
  type ShareItem,
} from "@/lib/community";
import { AccountChanged } from "@/lib/account";
import { resolveImage } from "@/lib/resolveImage";
import { errorMessage } from "@/store/toast";

type Picked = { blob: Blob; url: string; key: string };
type Order = { id: string; date: string; items: ShareItem[] };

/** Só para quem já passou pela página: o endereço pode trazer o pedido ou a peça escolhida. */
function fromAddress(items: ShareItem[]) {
  const params = new URLSearchParams(window.location.search);
  const item = items.find(({ id }) => id === params.get("item"));
  const orderId = item?.orderId ?? params.get("pedido");
  return {
    orderId: items.some((other) => other.orderId === orderId) ? orderId : null,
    itemId: item?.state === "available" ? item.id : null,
  };
}

function groupOrders(items: ShareItem[]): Order[] {
  const orders = new Map<string, Order>();
  for (const item of items) {
    const order = orders.get(item.orderId);
    if (order) order.items.push(item);
    else orders.set(item.orderId, { id: item.orderId, date: item.orderedAt, items: [item] });
  }
  return [...orders.values()];
}

const newKey = () =>
  // Fora de HTTPS, alguns navegadores não oferecem randomUUID.
  crypto.randomUUID?.() ??
  "10000000-1000-4000-8000-100000000000".replace(/[018]/g, (digit) =>
    (Number(digit) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(digit) / 4)))).toString(16),
  );

const STATE_LABEL: Record<ShareItem["state"], string | null> = {
  available: null,
  sent: "Foto já enviada",
  limit: "Limite de envios atingido",
};

const CHOICE =
  "flex min-h-14 cursor-pointer items-center gap-4 rounded-2xl border border-white/12 bg-white/[0.02] p-3 transition-colors has-[:checked]:border-[var(--gold)] has-[:checked]:bg-[var(--gold)]/[0.07] has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--gold)]";
const MARK = "h-5 w-5 shrink-0 accent-[var(--gold)]";

export default function ShareLook({
  customerId,
  data,
  onItems,
  onMore,
  onSent,
}: {
  customerId: string;
  data: MyCommunity;
  /** Compras encontradas pelo código, além das que já estão na lista. */
  onItems: (items: ShareItem[]) => void;
  onMore: () => Promise<void>;
  onSent: (orderId: string) => Promise<void>;
}) {
  const [chosen, setChosen] = useState(() => fromAddress(data.items));
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<Picked | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [showName, setShowName] = useState(false);
  const [consent, setConsent] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const thanks = useRef<HTMLDivElement>(null);
  /** Trava imediata: dois toques no mesmo instante não viram dois envios. */
  const sending = useRef(false);
  /** Quedas seguidas com a mesma foto. */
  const drops = useRef(0);
  const [searching, setSearching] = useState(false);

  // Sair da conta ou da tela cancela o envio, a busca e qualquer foto ainda em preparo.
  const leaving = useRef<AbortSignal | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    leaving.current = controller.signal;
    return () => controller.abort();
  }, []);

  const photoAddress = photo?.url;
  useEffect(
    () => () => {
      if (photoAddress) URL.revokeObjectURL(photoAddress);
    },
    [photoAddress],
  );
  useEffect(() => {
    if (sent) thanks.current?.focus();
  }, [sent]);

  const orders = groupOrders(data.items);
  const order = orders.find(({ id }) => id === chosen.orderId) ?? (orders.length === 1 ? orders[0] : undefined);
  const item = order?.items.find(({ id, state }) => id === chosen.itemId && state === "available");
  const busy = progress !== null;

  if (sent) {
    return (
      <div
        ref={thanks}
        tabIndex={-1}
        role="status"
        className="mt-8 rounded-3xl border border-[var(--gold)]/50 bg-[var(--gold)]/[0.06] p-6 text-center outline-none sm:p-10"
      >
        <Check size={30} strokeWidth={1.5} aria-hidden className="mx-auto text-[var(--gold)]" />
        <h2 className="bs-display mt-4 text-3xl">Recebemos seu look!</h2>
        <p className="mx-auto mt-3 max-w-md text-sm text-white/75 md:text-base">
          Sua fotografia será analisada antes de aparecer na Comunidade BLACKSTORE.
        </p>
        {data.items.some(({ state }) => state === "available") && (
          <button type="button" onClick={() => setSent(false)} className="bs-btn bs-btn-secondary mt-6">
            Enviar outro look
          </button>
        )}
      </div>
    );
  }

  if (!data.enabled) {
    return (
      <p className="mt-8 rounded-2xl border border-white/10 p-5 text-sm text-white/70">
        O envio de fotos está pausado no momento. Suas fotos continuam na lista abaixo.
      </p>
    );
  }

  if (data.items.length === 0) {
    return (
      <div className="mt-8 rounded-3xl border border-white/10 bg-white/[0.02] p-6 text-center sm:p-10">
        <h2 className="bs-display text-2xl">Ainda não há peças para fotografar</h2>
        <p className="mx-auto mt-3 max-w-md text-sm text-white/70">
          O envio é liberado quando o pedido está pago e entregue. Se você já recebeu e o pedido ainda
          não aparece como entregue, fale com a loja.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/account/orders" className="bs-btn bs-btn-primary">
            Ver meus pedidos
          </Link>
          <Link href="/catalog" className="bs-btn bs-btn-secondary">
            Conhecer a coleção
          </Link>
        </div>
      </div>
    );
  }

  function choose(next: typeof chosen) {
    setChosen(next);
    setError(null);
    // Outra peça é outro envio, mesmo com a mesma foto.
    setPhoto((current) => current && { ...current, key: newKey() });
  }

  /** Procura só entre as compras desta conta; o código nunca é consultado fora dela. */
  async function findByCode() {
    const signal = leaving.current;
    const wanted = code.trim().replace(/^#/, "").toLowerCase();
    if (searching || !signal) return;
    const valid = /^[0-9a-f-]{8,36}$/.test(wanted);
    let found = valid ? orders.find(({ id }) => id.toLowerCase().startsWith(wanted)) : undefined;
    if (valid && !found) {
      setSearching(true);
      try {
        // Compra antiga, fora do que já foi carregado.
        const { items } = await fetchItems(customerId, { code: wanted }, signal);
        onItems(items);
        found = groupOrders(items)[0];
      } catch (failure) {
        if (signal.aborted || failure instanceof AccountChanged) return;
        setCodeError(errorMessage(failure, "Não foi possível buscar agora. Tente de novo."));
        return;
      } finally {
        if (!signal.aborted) setSearching(false);
      }
    }
    if (!found) {
      setCodeError(
        "Nenhum pedido pago e entregue da sua conta tem este código. Confira em Meus pedidos.",
      );
      return;
    }
    setCodeError(null);
    choose({ orderId: found.id, itemId: null });
  }

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const signal = leaving.current;
    const file = event.target.files?.[0];
    // Permite escolher de novo o mesmo arquivo.
    event.target.value = "";
    if (!file || !signal) return;
    setPreparing(true);
    setPhotoError(null);
    setError(null);
    try {
      const blob = await preparePhoto(file);
      if (signal.aborted) return;
      drops.current = 0;
      setPhoto({ blob, url: URL.createObjectURL(blob), key: newKey() });
    } catch (failure) {
      if (signal.aborted) return;
      setPhotoError(errorMessage(failure, "Não foi possível abrir a foto."));
    } finally {
      setPreparing(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const signal = leaving.current;
    if (sending.current || !signal) return;
    if (!item) return setError("Escolha a peça que aparece na foto.");
    if (!photo) return setError("Escolha uma foto.");
    if (!consent) return setError("Marque a autorização para enviar.");
    sending.current = true;
    setError(null);
    setProgress(0);
    try {
      const submission = {
        customerId,
        itemId: item.id,
        // A mesma em todas as tentativas: se uma delas chegou, a API devolve a foto já gravada.
        key: photo.key,
        showName,
        consentVersion: data.consent.version,
      };
      const lighter = () => preparePhoto(photo.blob, LIGHT_UPLOAD_BYTES);
      const sendPhoto = (blob: Blob) =>
        submitPhoto({ ...submission, photo: blob }, setProgress, signal);
      try {
        // Na segunda queda seguida, vai uma versão mais leve.
        await sendPhoto(drops.current > 1 ? await lighter() : photo.blob);
      } catch (failure) {
        if (!(failure instanceof PhotoTooLarge) || photo.blob.size <= LIGHT_UPLOAD_BYTES) throw failure;
        setProgress(0);
        await sendPhoto(await lighter());
      }
      if (signal.aborted) return;
      drops.current = 0;
      setPhoto(null);
      setConsent(false);
      setShowName(false);
      setChosen({ orderId: null, itemId: null });
      setSent(true);
      await onSent(item.orderId);
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof UploadInterrupted) drops.current += 1;
      setError(errorMessage(failure, "Não foi possível enviar. Tente de novo."));
    } finally {
      sending.current = false;
      setProgress(null);
    }
  }

  const step = (number: number, title: string) => (
    <legend className="mb-4 flex items-center gap-3 text-base text-white">
      <span className="bs-step text-xs">{number}</span>
      {title}
    </legend>
  );
  const picker = (camera: boolean) => (
    <label
      className={`bs-btn cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--gold)] ${
        camera ? "bs-btn-secondary [@media(pointer:fine)]:hidden" : photo ? "bs-btn-secondary" : "bs-btn-primary"
      } ${preparing || busy ? "pointer-events-none opacity-55" : ""}`}
    >
      {camera ? <Camera size={16} aria-hidden /> : <ImagePlus size={16} aria-hidden />}
      {camera ? "Usar a câmera" : photo ? "Trocar foto" : "Escolher foto"}
      <input
        type="file"
        accept={PICKER_TYPES}
        capture={camera ? "environment" : undefined}
        disabled={preparing || busy}
        onChange={(event) => void handlePick(event)}
        className="sr-only"
      />
    </label>
  );

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="mt-8 space-y-10">
      <fieldset disabled={busy} className="min-w-0">
        {step(1, "De qual compra é o look?")}
        {(orders.length > 1 || data.itemsNext) && (
          <>
            <ul className="grid max-h-80 gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
              {orders.map(({ id, date, items }) => (
                <li key={id}>
                  <label className={CHOICE}>
                    <input
                      type="radio"
                      name="pedido"
                      className={MARK}
                      checked={order?.id === id}
                      onChange={() => {
                        setCodeError(null);
                        choose({ orderId: id, itemId: null });
                      }}
                    />
                    <span className="min-w-0 text-sm">
                      <span className="block text-white">Pedido {orderCode(id)}</span>
                      <span className="block text-white/65">
                        {new Date(date).toLocaleDateString("pt-BR")} · {items.length}{" "}
                        {items.length === 1 ? "peça" : "peças"}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            {data.itemsNext && (
              <button
                type="button"
                onClick={() => void onMore()}
                className="mt-2 min-h-11 text-sm text-white/70 underline underline-offset-4 hover:text-[var(--gold)]"
              >
                Ver compras mais antigas
              </button>
            )}
            <div className="mt-4">
              <label htmlFor="codigo" className="mb-1.5 block text-[13px] text-white/75">
                Ou informe o código da compra
              </label>
              <div className="flex max-w-sm gap-2">
                <input
                  id="codigo"
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    void findByCode();
                  }}
                  placeholder="#1a2b3c4d"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={codeError ? true : undefined}
                  aria-describedby={codeError ? "codigo-erro" : undefined}
                  className="bs-field h-12 w-full min-w-0 rounded-xl border border-white/15 bg-[#17171a] px-4 text-base text-white placeholder:text-white/45 focus:border-[var(--gold)]"
                />
                <button type="button" onClick={() => void findByCode()} disabled={searching} className="bs-btn bs-btn-secondary !px-5">
                  {searching ? "Buscando..." : "Buscar"}
                </button>
              </div>
              {codeError && (
                <p id="codigo-erro" role="alert" className="mt-2 text-[13px] text-red-400">
                  {codeError}
                </p>
              )}
            </div>
          </>
        )}

        {order && (
          <div role="radiogroup" aria-label="Peça que aparece na foto" className="mt-5 grid gap-2">
            {order.items.map((option) => (
              <label
                key={option.id}
                className={`${CHOICE} ${option.state === "available" ? "" : "!cursor-not-allowed opacity-60"}`}
              >
                <input
                  type="radio"
                  name="peca"
                  className={MARK}
                  disabled={option.state !== "available"}
                  checked={item?.id === option.id}
                  onChange={() => choose({ orderId: order.id, itemId: option.id })}
                />
                <span className="relative block aspect-[3/4] w-12 shrink-0 overflow-hidden rounded-lg bg-white/5">
                  <Image src={resolveImage(option.product.image)} alt="" fill sizes="48px" className="object-cover" />
                </span>
                <span className="min-w-0 text-sm">
                  <span className="block break-words text-white">{option.product.name}</span>
                  <span className="block text-white/65">
                    {[option.size && `Tamanho ${option.size}`, STATE_LABEL[option.state]]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <fieldset disabled={busy} className="min-w-0">
        {step(2, "Sua foto")}
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="relative flex aspect-[4/5] w-full max-w-[15rem] shrink-0 items-center justify-center self-center overflow-hidden rounded-2xl border border-white/12 bg-[linear-gradient(160deg,#1a1a1d,#101012_70%)]">
            {photo ? (
              // Prévia local, ainda não enviada.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photo.url} alt="Prévia da sua foto" className="h-full w-full object-contain" />
            ) : (
              <Camera size={30} strokeWidth={1.2} aria-hidden className="text-white/35" />
            )}
            {preparing && (
              <span role="status" className="absolute inset-0 flex items-center justify-center bg-black/60 text-sm">
                <LoaderCircle size={18} aria-hidden className="mr-2 animate-spin" /> Preparando...
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-col gap-3 sm:items-start">
              {picker(false)}
              {picker(true)}
            </div>
            <p className="mt-4 text-sm text-white/65">
              JPEG, PNG ou WebP. Boa luz e a peça inteira no quadro ajudam na aprovação.
            </p>
            {photoError && (
              <p role="alert" className="mt-3 text-sm text-red-400">
                {photoError}
              </p>
            )}
          </div>
        </div>
      </fieldset>

      <fieldset disabled={busy} className="min-w-0">
        {step(3, "Como você quer aparecer")}
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={CHOICE}>
            <input type="radio" name="nome" className={MARK} checked={!showName} onChange={() => setShowName(false)} />
            <span className="text-sm">Sem o meu nome</span>
          </label>
          <label className={CHOICE}>
            <input type="radio" name="nome" className={MARK} checked={showName} onChange={() => setShowName(true)} />
            <span className="text-sm">Com o meu primeiro nome</span>
          </label>
        </div>
        <p className="mt-5 text-sm leading-relaxed text-white/70">
          Participar é opcional e não muda nada na sua compra. A foto só aparece no site depois da
          aprovação da loja.
        </p>
        <label className={`${CHOICE} mt-3 !items-start !p-4`}>
          <input
            type="checkbox"
            className={`${MARK} mt-0.5`}
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span className="text-sm leading-relaxed text-white/80">{data.consent.text}</span>
        </label>
        <Link
          href="/privacidade#retencao"
          target="_blank"
          className="mt-2 inline-flex min-h-11 items-center text-sm text-white/65 underline underline-offset-4 hover:text-[var(--gold)]"
        >
          Como a loja cuida da sua foto
        </Link>
      </fieldset>

      <div>
        {error && (
          <p role="alert" className="mb-4 text-sm text-red-400">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy || preparing} className="bs-btn bs-btn-primary w-full sm:w-auto sm:min-w-64">
          {busy ? (
            <>
              <LoaderCircle size={17} aria-hidden className="animate-spin" />
              {progress < 1 ? `Enviando ${Math.round(progress * 100)}%` : "Conferindo a foto..."}
            </>
          ) : (
            "Enviar para análise"
          )}
        </button>
        {busy && (
          <progress className="bs-progress mt-4 block sm:max-w-64" max={1} value={progress} aria-label="Envio da foto" />
        )}
      </div>
    </form>
  );
}
