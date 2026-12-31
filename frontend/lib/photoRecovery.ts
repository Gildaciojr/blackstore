/**
 * Fotos da Comunidade que não carregaram. Uma falha não significa que a foto foi retirada: só a
 * lista da galeria diz isso. Aqui a foto é pedida de novo, poucas vezes e cada vez mais devagar,
 * e volta sozinha ao lugar dela.
 */
import { photoImage, type GalleryPhoto, type PhotoView } from "@/lib/community";

export type PhotoHealth = {
  /** Muda a cada recuperação: a falha de um pedido antigo não atinge o novo. */
  version: number;
  /** `waiting`: acabou de falhar. `lost`: a nova tentativa também falhou, mas ainda pode voltar. */
  state: "ok" | "waiting" | "lost";
};

export type FailedPhoto = { photo: GalleryPhoto; view: PhotoView; version: number; sizes: string };

/** Entre uma tentativa e a seguinte. Depois da última, só um motivo novo recomeça. */
const DELAYS_MS = [2_000, 6_000, 18_000, 45_000];
/** Pedidos ao mesmo tempo. Se todos falham, o problema é geral e o resto espera. */
const BATCH = 4;
const PROBE_TIMEOUT_MS = 20_000;
/** Voltar à aba e recuperar a rede costumam acontecer juntos: contam como um motivo só. */
const MIN_GAP_MS = 3_000;
/** Falhas separadas por este tempo são problemas diferentes. */
const QUIET_MS = 60_000;
/** Conferências da galeria que ainda rendem uma tentativa, com as outras esgotadas. */
const MAX_CONFIRMATIONS = 5;
/** Foto que volta e falha sem parar deixa de ser pedida sozinha depois de tantas tentativas. */
const MAX_ATTEMPTS = 30;

const HEALTHY: PhotoHealth = { version: 0, state: "ok" };
const keyOf = (id: string, view: PhotoView) => `${id}:${view}`;

export type Health = ReadonlyMap<string, PhotoHealth>;

export const NO_FAILURES: Health = new Map();

export const healthOf = (health: Health, id: string, view: PhotoView) =>
  health.get(keyOf(id, view)) ?? HEALTHY;

export class PhotoRecovery {
  private health: Health = NO_FAILURES;
  /** Fotos à espera, na ordem em que serão pedidas. */
  private readonly queue = new Map<string, Omit<FailedPhoto, "version">>();
  /** Mantém na memória o que acabou de chegar, até o cartão usar. */
  private readonly arrived = new Map<string, HTMLImageElement>();
  private readonly shown = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private tries = 0;
  private confirmations = 0;
  private lastWave = 0;
  /** Cada visita usa endereços próprios nas novas tentativas, nunca os de uma visita anterior. */
  private readonly base = Date.now();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.pause();
    };
  };

  readonly snapshot = () => this.health;

  /** A foto abriu na galeria: pode ocupar o lugar de outra. */
  readonly loaded = (id: string) => {
    if (this.shown.has(id)) return;
    this.shown.add(id);
    // Só interessa a quem está desenhando quando há um lugar vago.
    if (this.queue.size > 0) this.publish(new Map(this.health));
  };

  readonly hasLoaded = (id: string) => this.shown.has(id);

  /** Devolve falso quando a falha é repetida ou de um pedido antigo. */
  report({ photo, view, version, sizes }: FailedPhoto) {
    const key = keyOf(photo.id, view);
    const known = this.health.get(key) ?? HEALTHY;
    if (known.state !== "ok" || known.version !== version) return false;
    if (Date.now() - this.lastWave > QUIET_MS && version - this.base < MAX_ATTEMPTS) this.tries = 0;
    this.set(key, { version, state: this.exhausted() ? "lost" : "waiting" });
    this.queue.set(key, { photo, view, sizes });
    this.schedule();
    return true;
  }

  /** A conexão voltou ou a cliente voltou à página: recomeça do início. */
  wake() {
    if (this.queue.size === 0) return;
    this.tries = 0;
    this.confirmations = 0;
    if (this.running) return;
    this.pause();
    if (Date.now() - this.lastWave < MIN_GAP_MS) this.schedule();
    else void this.wave();
  }

  /** A galeria respondeu: o que saiu dela é esquecido, e o que continua merece outra chance. */
  confirm(photos: GalleryPhoto[]) {
    const listed = new Set(photos.map(({ id }) => id));
    const gone = [...this.health.keys()].filter((key) => !listed.has(key.split(":")[0]));
    if (gone.length > 0) {
      const next = new Map(this.health);
      for (const key of gone) {
        next.delete(key);
        this.queue.delete(key);
        this.arrived.delete(key);
      }
      this.publish(next);
    }
    if (this.queue.size === 0 || this.running || this.timer || !this.exhausted()) return;
    if (this.confirmations >= MAX_CONFIRMATIONS) return;
    this.confirmations += 1;
    void this.wave();
  }

  private exhausted() {
    return this.tries >= DELAYS_MS.length;
  }

  private pause() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private schedule() {
    if (this.timer || this.running || this.queue.size === 0 || this.exhausted()) return;
    // Um pouco de acaso evita que todos os visitantes voltem no mesmo instante.
    const wait = DELAYS_MS[this.tries] * (1 + Math.random() * 0.3);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.wave();
    }, wait);
  }

  private async wave() {
    // Aba oculta, sem rede ou seção fora da página: quem chama `wake` retoma.
    if (document.hidden || !navigator.onLine || this.listeners.size === 0) return;
    this.running = true;
    this.tries += 1;
    this.lastWave = Date.now();
    const pending = [...this.queue.keys()];
    while (pending.length > 0) {
      const results = await Promise.all(pending.splice(0, BATCH).map((key) => this.retry(key)));
      if (!results.includes(true)) break;
    }
    const next = new Map(this.health);
    for (const key of this.queue.keys()) {
      next.set(key, { version: next.get(key)?.version ?? 0, state: "lost" });
    }
    this.publish(next);
    this.running = false;
    this.schedule();
  }

  private async retry(key: string) {
    const failed = this.queue.get(key);
    if (!failed) return false;
    const version = Math.max(this.base, this.health.get(key)?.version ?? 0) + 1;
    const image = await download(failed, version);
    // Saiu da galeria enquanto era pedida: não volta.
    if (!this.queue.delete(key)) return false;
    if (!image) {
      // Vai para o fim: na próxima vez, as que ainda não foram pedidas têm preferência.
      this.queue.set(key, failed);
      this.set(key, { version, state: "lost" });
      return false;
    }
    this.arrived.set(key, image);
    this.set(key, { version, state: "ok" });
    return true;
  }

  private set(key: string, value: PhotoHealth) {
    this.publish(new Map(this.health).set(key, value));
  }

  private publish(health: Health) {
    this.health = health;
    this.listeners.forEach((listener) => listener());
  }
}

/** Baixa fora da tela, com os mesmos endereços e medidas do cartão. */
function download({ photo, view, sizes }: Omit<FailedPhoto, "version">, version: number) {
  return new Promise<HTMLImageElement | null>((resolve) => {
    const image = new Image();
    const finish = (result: HTMLImageElement | null) => {
      clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      if (!result) {
        image.removeAttribute("srcset");
        image.removeAttribute("src");
      }
      resolve(result);
    };
    const timer = setTimeout(() => finish(null), PROBE_TIMEOUT_MS);
    image.onload = () => finish(image.naturalWidth > 0 ? image : null);
    image.onerror = () => finish(null);
    const { src, srcSet } = photoImage(photo, view, version);
    image.sizes = sizes;
    image.srcset = srcSet;
    image.src = src;
  });
}
