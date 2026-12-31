/**
 * Contagem de visitas da própria loja, sem serviços externos. Vão para a API um código
 * aleatório deste navegador, o código do aviso, se a tela é de toque e, só na chegada, o nome do
 * site de origem e as marcas de campanha: nunca a conta, o endereço completo ou identificadores
 * de anúncio. Uma falha aqui não afeta nada na loja.
 */
import { API_URL } from "@/lib/api";
import { ARRIVAL_KEY, currentVisitor, newId, visitorId } from "@/lib/visitor";

/** Uso contínuo da mesma página: no máximo um aviso neste intervalo. */
const PULSE_MS = 2 * 60_000;
const RETRY_MS = 5_000;
/** Por quanto tempo uma chegada sem confirmação ainda acompanha os avisos seguintes. */
const ARRIVAL_MS = 30 * 60_000;
/** Rotas antigas de administração dentro da loja: não são visitas. */
const NOT_COUNTED = /^\/dashboard(\/|$)/;

let lastPath: string | null = null;
let lastViewAt = 0;
let lastSentAt = 0;
let firstView = true;

/** Nome do site anterior, sem caminho nem parâmetros. */
const referrerHost = () => {
  try {
    return new URL(document.referrer).hostname.slice(0, 100);
  } catch {
    return "";
  }
};

/** Lido do endereço com que a pessoa chegou, que não muda com a navegação interna. */
function originFields() {
  const body = new URLSearchParams();
  const [arrival] = performance.getEntriesByType("navigation");
  const params = new URL(arrival?.name || window.location.href).searchParams;
  const host = referrerHost();
  if (host) body.set("ref", host);
  for (const name of ["source", "medium", "campaign"]) {
    const value = params.get(`utm_${name}`);
    if (value) body.set(name, value.slice(0, 100));
  }
  // Só a existência do clique de anúncio; o identificador não sai do navegador.
  const click = ["gclid", "gbraid", "wbraid"].some((key) => params.has(key))
    ? "google"
    : params.has("ttclid")
      ? "tiktok"
      : params.has("msclkid")
        ? "microsoft"
        : null;
  if (click) body.set("ad", click);
  return body;
}

/*
 * A origem só vale quando a API cria a visita. Por isso os dados da chegada seguem em todos os
 * avisos até um deles ser aceito: se o primeiro se perder, o seguinte leva a mesma origem.
 */
let memoryArrival: { fields: string; until: number } | null = null;

function pendingArrival() {
  try {
    const saved = sessionStorage.getItem(ARRIVAL_KEY);
    memoryArrival = saved ? JSON.parse(saved) : null;
  } catch {
    // Armazenamento indisponível: vale o que está na memória.
  }
  return memoryArrival && memoryArrival.until > Date.now() ? memoryArrival.fields : null;
}

function keepArrival(fields: string | null) {
  memoryArrival = fields === null ? null : { fields, until: Date.now() + ARRIVAL_MS };
  try {
    if (memoryArrival) sessionStorage.setItem(ARRIVAL_KEY, JSON.stringify(memoryArrival));
    else sessionStorage.removeItem(ARRIVAL_KEY);
  } catch {
    // Só na memória.
  }
}

function send(kind: "view" | "pulse", entry: boolean) {
  const visitor = visitorId();
  // Sem o código não há visita para prolongar.
  if (!visitor && kind === "pulse") return;
  lastSentAt = Date.now();

  // Como formulário, o navegador dispensa a pré-consulta: um pedido por aviso, não dois.
  const body = new URLSearchParams({ event: newId(), kind });
  if (navigator.maxTouchPoints > 1) body.set("touch", "true");

  let arrival: string | null = null;
  if (visitor) {
    body.set("visitor", visitor);
    arrival = pendingArrival();
    // A primeira chegada vale: outra campanha antes da confirmação não a substitui.
    if (arrival === null && entry) keepArrival((arrival = originFields().toString()));
    if (arrival !== null) {
      body.set("entry", "true");
      new URLSearchParams(arrival).forEach((value, name) => body.set(name, value));
    }
  } else {
    keepArrival(null);
    if (entry) body.set("entry", "true");
  }

  const request = async () => {
    const response = await fetch(`${API_URL}/visits`, {
      method: "POST",
      body,
      credentials: "omit",
      keepalive: true,
      priority: "low",
    });
    if (response.ok && arrival !== null && arrival === pendingArrival()) keepArrival(null);
  };
  // Uma única repetição, com o mesmo código: se o primeiro chegou, a API não conta de novo.
  request().catch(() =>
    setTimeout(() => {
      // A escolha pode ter mudado, nesta ou em outra aba, enquanto o envio esperava.
      if (visitor && currentVisitor() !== visitor) return;
      request().catch(() => undefined);
    }, RETRY_MS),
  );
}

/** Página pré-carregada ou aberta em segundo plano só conta quando aparece. */
function whenVisible(action: () => void) {
  if (!document.hidden) {
    action();
    return;
  }
  const onChange = () => {
    if (document.hidden) return;
    document.removeEventListener("visibilitychange", onChange);
    action();
  };
  document.addEventListener("visibilitychange", onChange);
}

const navigationType = () => {
  const [entry] = performance.getEntriesByType("navigation");
  return entry instanceof PerformanceNavigationTiming ? entry.type : "navigate";
};

const cameFromStore = () => {
  try {
    return new URL(document.referrer).origin === window.location.origin;
  } catch {
    return false;
  }
};

export function recordView(pathname: string) {
  if (NOT_COUNTED.test(pathname) || navigator.webdriver) return;
  // O React pode repetir o efeito da mesma página.
  if (pathname === lastPath && Date.now() - lastViewAt < 1_000) return;
  lastPath = pathname;
  lastViewAt = Date.now();
  whenVisible(() => {
    const type = firstView ? navigationType() : "navigate";
    const entry = firstView && type === "navigate" && !cameFromStore();
    firstView = false;
    // Recarregar a mesma página mostra atividade, mas não é uma página nova.
    send(type === "reload" ? "pulse" : "view", entry);
  });
}

/** Acompanha quem continua usando a mesma página e quem volta a ela. */
export function watchActivity() {
  const active = () => {
    if (document.hidden || navigator.webdriver || lastPath === null) return;
    if (NOT_COUNTED.test(window.location.pathname)) return;
    if (Date.now() - lastSentAt >= PULSE_MS) send("pulse", false);
  };
  const restored = (event: PageTransitionEvent) => {
    if (event.persisted) recordView(window.location.pathname);
  };
  const options = { passive: true, capture: true };
  // Rolagem só a da página: os carrosséis rolam sozinhos e manteriam a aba parada "online".
  const signals = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
  signals.forEach((name) => window.addEventListener(name, active, options));
  window.addEventListener("scroll", active, { passive: true });
  window.addEventListener("pageshow", restored);
  return () => {
    signals.forEach((name) => window.removeEventListener(name, active, options));
    window.removeEventListener("scroll", active);
    window.removeEventListener("pageshow", restored);
  };
}
