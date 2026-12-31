"use client";

import { Pause, Play } from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FocusEvent,
  type PointerEvent,
} from "react";
import CommunityPhoto from "@/components/community/CommunityPhoto";
import { photoAlt, type GalleryPhoto } from "@/lib/community";
import { reducedMotion, savesData, watchReducedMotion } from "@/lib/device";
import { healthOf, type FailedPhoto, type Health, type PhotoRecovery } from "@/lib/photoRecovery";

/** Tempo para uma coluna andar uma foto. Cada coluna tem o próprio ritmo. */
const PHOTO_SECONDS = 11;
const PACE = [1, 1.18, 0.9, 1.08];
/** Fotos por coluna que já aparecem ou estão logo atrás da borda. */
const FIRST = 3;
/** Cada coluna precisa ser mais alta que o mural para a volta não deixar vão. */
const MIN_PER_COLUMN = 3;
/** Sem movimento, quantas fotos aparecem antes de pedir mais. */
const STILL_FIRST = 6;

const WIDE = "(min-width: 96rem)";
const MEDIUM = "(min-width: 40rem)";

function watchWidth(notify: () => void) {
  const queries = [WIDE, MEDIUM].map((query) => window.matchMedia(query));
  queries.forEach((query) => query.addEventListener("change", notify));
  return () => queries.forEach((query) => query.removeEventListener("change", notify));
}
const widestColumns = () =>
  window.matchMedia(WIDE).matches ? 4 : window.matchMedia(MEDIUM).matches ? 3 : 2;

/** Proporção real da foto, contida para nenhuma dominar a coluna. */
const ratioOf = (photo: GalleryPhoto) =>
  Math.min(0.9, Math.max(0.66, photo.width / photo.height));

const SIZES = "(max-width: 639px) 46vw, (max-width: 1023px) 30vw, (max-width: 1535px) 19vw, 220px";

type Place = { photo: GalleryPhoto; index: number };

/**
 * Enquanto uma foto não abre, outra da mesma coluna, já baixada, ocupa o cartão. A busca começa
 * do lado oposto da volta, para as duas não aparecerem juntas, e nenhuma é emprestada duas vezes.
 */
function findStandIns(lane: Place[], health: Health, hasLoaded: (id: string) => boolean) {
  const stateOf = (id: string) => healthOf(health, id, "card").state;
  const standIns = new Map<string, Place>();
  const used = new Set<string>();
  lane.forEach((own, place) => {
    if (stateOf(own.photo.id) !== "lost") return;
    const start = place + Math.floor(lane.length / 2);
    const found = lane
      .map((_, step) => lane[(start + step) % lane.length])
      .find(({ photo: { id } }) => stateOf(id) === "ok" && hasLoaded(id) && !used.has(id));
    if (!found) return;
    used.add(found.photo.id);
    standIns.set(own.photo.id, found);
  });
  return standIns;
}

type WallProps = {
  photos: GalleryPhoto[];
  health: Health;
  recovery: PhotoRecovery;
  /** Uma foto está aberta por cima. */
  held: boolean;
  heightClass: string;
  onOpen: (index: number) => void;
  onFailed: (failure: FailedPhoto) => void;
};

/**
 * Mural em movimento. As colunas andam só com `transform`, em sentidos alternados, e param
 * fora da tela, com a aba oculta, durante o toque ou o foco e quando a cliente pede.
 */
export default function PhotoWall({
  photos,
  health,
  recovery,
  held,
  heightClass,
  onOpen,
  onFailed,
}: WallProps) {
  const wall = useRef<HTMLDivElement>(null);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const [touching, setTouching] = useState(false);
  const [focused, setFocused] = useState(false);
  /** Quantas fotos de cada coluna já foram pedidas. */
  const [reach, setReach] = useState(FIRST);

  const reduced = useSyncExternalStore(watchReducedMotion, reducedMotion, () => false);
  const [frugal] = useState(savesData);
  const widest = useSyncExternalStore(watchWidth, widestColumns, () => 2);

  const columns = Math.max(2, Math.min(widest, Math.floor(photos.length / MIN_PER_COLUMN)));
  const perColumn = Math.ceil(photos.length / columns);
  const still = reduced || frugal;
  const running = !still && visible && !paused && !touching && !focused && !held;

  useEffect(() => {
    const element = wall.current;
    if (!element) return;
    let inView = false;
    const update = () => setVisible(inView && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      update();
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, [still]);

  // Uma foto por vez à frente do movimento: quem só passa pela seção não baixa o mural todo.
  useEffect(() => {
    if (!running || reach >= perColumn) return;
    const pace = Math.min(...PACE.slice(0, columns));
    const timer = setTimeout(
      () => setReach((value) => value + 1),
      reach === FIRST ? 1200 : PHOTO_SECONDS * pace * 700,
    );
    return () => clearTimeout(timer);
  }, [running, reach, perColumn, columns]);

  useEffect(
    () => () => {
      if (release.current) clearTimeout(release.current);
    },
    [],
  );

  if (still) return <StillGrid {...{ photos, health, recovery, onOpen, onFailed }} />;

  function hold() {
    if (release.current) clearTimeout(release.current);
    setTouching(true);
  }
  function letGo(delay: number) {
    if (release.current) clearTimeout(release.current);
    release.current = setTimeout(() => setTouching(false), delay);
  }

  return (
    <div className="relative">
      <div
        ref={wall}
        data-running={running ? "" : undefined}
        onPointerEnter={(event: PointerEvent) => event.pointerType === "mouse" && hold()}
        onPointerLeave={(event: PointerEvent) => event.pointerType === "mouse" && letGo(0)}
        onTouchStart={hold}
        onTouchEnd={() => letGo(1500)}
        onTouchCancel={() => letGo(1500)}
        onFocus={(event: FocusEvent) => setFocused(event.target.matches(":focus-visible"))}
        onBlur={() => {
          setFocused(false);
          // O navegador rola o mural para mostrar a foto focada; aqui ele volta ao lugar.
          if (wall.current) wall.current.scrollTop = 0;
        }}
        className={`bs-wall flex gap-3 overflow-hidden md:gap-4 ${heightClass}`}
      >
        {Array.from({ length: columns }, (_, column) => {
          const lane = photos
            .map((photo, index) => ({ photo, index }))
            .filter(({ index }) => index % columns === column);
          const down = column % 2 === 1;
          /** Vez da foto: na coluna que desce, depois das primeiras entram as do fim. */
          const turn = (place: number) =>
            down && place >= FIRST ? FIRST + (lane.length - 1 - place) : place;
          const standIns = findStandIns(lane, health, recovery.hasLoaded);

          return (
            <div
              key={column}
              className="bs-wall-lane min-w-0 flex-1"
              style={{ animationDelay: `${column * 140}ms` }}
            >
              <div
                className="bs-wall-column"
                data-down={down ? "" : undefined}
                style={{
                  animationDuration: `${lane.length * PHOTO_SECONDS * PACE[column % PACE.length]}s`,
                }}
              >
                {[false, true].map((copy) => (
                  <div key={String(copy)} className="flex flex-col gap-3 pb-3 md:gap-4 md:pb-4">
                    {lane.map((own, place) => {
                      const standIn = standIns.get(own.photo.id);
                      const { photo, index } = standIn ?? own;
                      return (
                        <CommunityPhoto
                          key={standIn ? `${own.photo.id}:${photo.id}` : photo.id}
                          photo={photo}
                          requested={turn(place) < reach}
                          eager
                          health={healthOf(health, photo.id, "card")}
                          sizes={SIZES}
                          label={`Ver look: ${photoAlt(photo)}`}
                          // Quem empresta a foto já é lido no próprio lugar.
                          decorative={copy || standIn !== undefined}
                          // O cartão mantém a medida: nada se desloca com a troca.
                          style={{ aspectRatio: ratioOf(own.photo) }}
                          onOpen={() => onOpen(index)}
                          onLoaded={recovery.loaded}
                          onFailed={onFailed}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        onClick={() => setPaused((value) => !value)}
        aria-label={paused ? "Reproduzir o movimento das fotos" : "Pausar o movimento das fotos"}
        className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white transition-colors hover:border-[var(--gold)] hover:text-[var(--gold)]"
      >
        {paused ? <Play size={15} aria-hidden /> : <Pause size={15} aria-hidden />}
      </button>
    </div>
  );
}

/** Movimento reduzido, economia de dados ou rede lenta: as mesmas fotos, paradas. */
function StillGrid({
  photos,
  health,
  recovery,
  onOpen,
  onFailed,
}: Pick<WallProps, "photos" | "health" | "recovery" | "onOpen" | "onFailed">) {
  const [all, setAll] = useState(false);
  const places = photos.map((photo, index) => ({ photo, index }));
  const lost = ({ photo }: Place) => healthOf(health, photo.id, "card").state === "lost";
  // Uma foto que não abre cede a vez para a seguinte enquanto houver outras guardadas.
  const shown = all
    ? places
    : [...places.filter((place) => !lost(place)), ...places.filter(lost)].slice(0, STILL_FIRST);
  return (
    <div>
      <ul className="mx-auto grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        {shown.map(({ photo, index }) => (
          <li key={photo.id}>
            <CommunityPhoto
              photo={photo}
              requested
              health={healthOf(health, photo.id, "card")}
              sizes="(max-width: 639px) 46vw, 220px"
              label={`Ver look: ${photoAlt(photo)}`}
              className="aspect-[4/5]"
              onOpen={() => onOpen(index)}
              onLoaded={recovery.loaded}
              onFailed={onFailed}
            />
          </li>
        ))}
      </ul>
      {!all && photos.length > STILL_FIRST && (
        <div className="mt-4 text-center">
          <button type="button" onClick={() => setAll(true)} className="bs-btn bs-btn-secondary">
            Ver mais looks
          </button>
        </div>
      )}
    </div>
  );
}
