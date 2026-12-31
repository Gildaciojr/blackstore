/** Código aleatório deste navegador para a contagem de visitas, e a escolha de não usá-lo. */

const VISITOR_KEY = "bs_visitor";
const REFUSAL_KEY = "bs_visits_off";
/** Chegada ainda não confirmada pela API (lib/visits.ts). Vale só nesta aba. */
export const ARRIVAL_KEY = "bs_arrival";
/** Depois disto o código é descartado e outro é sorteado. */
const LIFE_MS = 90 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** `crypto.randomUUID` não existe em celulares com sistema mais antigo. */
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [8, 12, 16, 20, 32]
    .map((end, index, ends) => hex.slice(ends[index - 1] ?? 0, end))
    .join("-");
}

/** O navegador pede para não ser acompanhado: vale como recusa. */
export function browserRefuses() {
  const { globalPrivacyControl, doNotTrack } = navigator as Navigator & {
    globalPrivacyControl?: boolean;
  };
  return globalPrivacyControl === true || doNotTrack === "1";
}

export const hasRefused = () => localStorage.getItem(REFUSAL_KEY) === "1";

export function setRefused(refused: boolean) {
  if (refused) {
    localStorage.setItem(REFUSAL_KEY, "1");
    localStorage.removeItem(VISITOR_KEY);
    sessionStorage.removeItem(ARRIVAL_KEY);
  } else {
    localStorage.removeItem(REFUSAL_KEY);
  }
}

/** Armazenamento bloqueado é trocado por um em memória (lib/storageFallback.ts). */
const storageLasts = () =>
  !("value" in (Object.getOwnPropertyDescriptor(window, "localStorage") ?? {}));

function savedVisitor() {
  const [id, until] = (localStorage.getItem(VISITOR_KEY) ?? "").split("|");
  return UUID.test(id) && Number(until) > Date.now() ? id : null;
}

/** O código ainda permitido agora, sem criar outro. Usado antes de repetir um envio. */
export function currentVisitor(): string | null {
  try {
    return hasRefused() || browserRefuses() || !storageLasts() ? null : savedVisitor();
  } catch {
    return null;
  }
}

/** Nulo quando a pessoa recusou, o navegador recusa ou o código não teria como durar. */
export function visitorId(): string | null {
  try {
    if (hasRefused() || browserRefuses()) {
      localStorage.removeItem(VISITOR_KEY);
      return null;
    }
    if (!storageLasts()) return null;
    if (!savedVisitor()) localStorage.setItem(VISITOR_KEY, `${newId()}|${Date.now() + LIFE_MS}`);
    // Lido de novo: outra aba pode ter gravado o dela ao mesmo tempo, e a última vale.
    return savedVisitor();
  } catch {
    return null;
  }
}
