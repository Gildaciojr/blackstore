"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import MyLooks from "@/components/community/MyLooks";
import ShareLook from "@/components/community/ShareLook";
import { useAccountId } from "@/hooks/useAccountId";
import { AccountChanged } from "@/lib/account";
import {
  fetchCommunity,
  fetchItems,
  fetchPhotos,
  mergeById,
  type MyCommunity,
  type MyPhoto,
  type ShareItem,
} from "@/lib/community";
import { errorMessage, notify } from "@/store/toast";

export default function MyLooksPage() {
  const customerId = useAccountId();

  return (
    <section className="mx-auto min-h-[70vh] w-full max-w-3xl px-4 py-10 md:py-16">
      <Link
        href="/account"
        className="inline-flex min-h-11 items-center text-sm text-white/65 hover:text-[var(--gold)]"
      >
        ← Minha conta
      </Link>
      <h1 className="bs-heading mt-2">Compartilhe seu look</h1>
      <p className="mt-3 max-w-xl text-sm text-white/70 md:text-base">
        Escolha uma peça que você já recebeu e envie uma foto usando. Ela passa por uma análise antes
        de aparecer na Comunidade BLACKSTORE.
      </p>
      {/* Tudo o que é da conta vive aqui dentro: outra conta começa do zero. */}
      {customerId && <AccountLooks key={customerId} customerId={customerId} />}
    </section>
  );
}

const newestFirst = (a: string, b: string) => Date.parse(b) - Date.parse(a);
const sortItems = (items: ShareItem[]) =>
  [...items].sort((a, b) => newestFirst(a.orderedAt, b.orderedAt));
const sortPhotos = (photos: MyPhoto[]) =>
  [...photos].sort((a, b) => newestFirst(a.createdAt, b.createdAt));

function AccountLooks({ customerId }: { customerId: string }) {
  const [data, setData] = useState<MyCommunity | null>(null);
  const [error, setError] = useState<string | null>(null);
  const leaving = useRef<AbortSignal | null>(null);

  const addItems = useCallback(
    (items: ShareItem[]) =>
      setData((known) => known && { ...known, items: sortItems(mergeById(known.items, items)) }),
    [],
  );

  const load = useCallback(
    async (signal: AbortSignal) => {
      try {
        const next = await fetchCommunity(customerId, signal);
        const wanted = new URLSearchParams(window.location.search).get("pedido");
        // Link de um pedido antigo, fora da primeira parte da lista.
        if (wanted && next.itemsNext && !next.items.some(({ orderId }) => orderId === wanted)) {
          const older = await fetchItems(customerId, { code: wanted }, signal).catch(() => null);
          if (older) next.items = sortItems(mergeById(next.items, older.items));
        }
        if (signal.aborted) return;
        setData(next);
        setError(null);
      } catch (failure) {
        if (signal.aborted) return;
        setError(errorMessage(failure, "Não foi possível carregar suas compras."));
      }
    },
    [customerId],
  );

  useEffect(() => {
    const controller = new AbortController();
    leaving.current = controller.signal;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  /** Uma leitura complementar; a falha vira aviso e o que já está na tela continua. */
  async function extend(read: (signal: AbortSignal) => Promise<void>) {
    const signal = leaving.current;
    if (!signal || signal.aborted) return;
    try {
      await read(signal);
    } catch (failure) {
      if (signal.aborted || failure instanceof AccountChanged) return;
      notify.error(errorMessage(failure, "Não foi possível carregar. Tente de novo."));
    }
  }

  const moreItems = () =>
    extend(async (signal) => {
      if (!data?.itemsNext) return;
      const page = await fetchItems(customerId, { after: data.itemsNext }, signal);
      addItems(page.items);
      setData((known) => known && { ...known, itemsNext: page.next });
    });

  const morePhotos = () =>
    extend(async (signal) => {
      if (!data?.photosNext) return;
      const page = await fetchPhotos(customerId, data.photosNext, signal);
      setData(
        (known) =>
          known && {
            ...known,
            photos: sortPhotos(mergeById(known.photos, page.photos)),
            photosNext: page.next,
          },
      );
    });

  /** Depois de um envio: a foto nova entra na lista e as peças do pedido mudam de situação. */
  const refresh = (orderId: string) =>
    extend(async (signal) => {
      const [next, order] = await Promise.all([
        fetchCommunity(customerId, signal),
        fetchItems(customerId, { code: orderId }, signal),
      ]);
      setData(
        (known) =>
          known && {
            ...known,
            enabled: next.enabled,
            consent: next.consent,
            items: sortItems(mergeById(mergeById(known.items, next.items), order.items)),
            photos: sortPhotos(mergeById(known.photos, next.photos)),
          },
      );
    });

  function changed(photo: MyPhoto) {
    setData((known) => known && { ...known, photos: mergeById(known.photos, [photo]) });
    void extend(async (signal) => {
      addItems((await fetchItems(customerId, { code: photo.orderId }, signal)).items);
    });
  }

  return (
    <>
      {error && (
        <div role="alert" className="mt-8 rounded-2xl border border-red-400/30 p-5 text-sm text-red-300">
          <p>{error}</p>
          <button
            type="button"
            onClick={() => leaving.current && void load(leaving.current)}
            className="mt-2 min-h-11 underline underline-offset-4"
          >
            Tentar de novo
          </button>
        </div>
      )}
      {!data && !error && (
        <p role="status" className="mt-8 text-sm text-white/65">
          Carregando suas compras...
        </p>
      )}

      {data && (
        <>
          <ShareLook
            customerId={customerId}
            data={data}
            onItems={addItems}
            onMore={moreItems}
            onSent={refresh}
          />
          <MyLooks
            customerId={customerId}
            photos={data.photos}
            more={data.photosNext !== null}
            onMore={morePhotos}
            onChanged={changed}
          />
        </>
      )}
    </>
  );
}
