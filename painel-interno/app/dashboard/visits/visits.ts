/** Leituras da Central de Visitas. Datas e horas dos pontos já chegam no fuso da loja. */

export type Metric = "visitors" | "sessions" | "views";
export type Totals = Record<Metric, number>;

/** `previous` é nulo quando não há histórico que cubra o trecho equivalente inteiro. */
export type Period = { current: Totals; previous: Totals | null };

export type Summary = { since: string | null; day: Period; week: Period; month: Period };
export type Online = { online: number; minutes: number };

export type Range = "today" | "7d" | "30d" | "month" | "90d";
export type Device = "MOBILE" | "DESKTOP" | "TABLET" | "OTHER";
export type Point = Totals & { at: string };

export type Series = {
  range: Range;
  unit: "hour" | "day";
  since: string | null;
  points: Point[];
  totals: Totals;
  devices: { device: Device; sessions: number }[];
  anonymous: { visits: number; views: number };
};

export const RANGES: { value: Range; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
  { value: "month", label: "Este mês" },
  { value: "90d", label: "90 dias" },
];

export const METRICS: { value: Metric; label: string; one: string; many: string }[] = [
  { value: "visitors", label: "Visitantes únicos", one: "visitante", many: "visitantes" },
  { value: "sessions", label: "Sessões", one: "sessão", many: "sessões" },
  { value: "views", label: "Visualizações", one: "visualização", many: "visualizações" },
];

const integer = new Intl.NumberFormat("pt-BR");
export const count = (value: number) => integer.format(value);

const percent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const smallPercent = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
export const share = (value: number) => `${(value < 10 ? smallPercent : percent).format(value)}%`;

/** O texto traz a hora da loja; lido como UTC, não muda com o fuso do aparelho. */
const storeTime = (at: string) => new Date(`${at}:00Z`);
const day = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("pt-BR", {
  weekday: "short",
  day: "2-digit",
  month: "2-digit",
  timeZone: "UTC",
});

export const shortLabel = (at: string, unit: Series["unit"]) =>
  unit === "hour" ? `${at.slice(11, 13)}h` : day.format(storeTime(at));

export function longLabel(at: string, unit: Series["unit"]) {
  if (unit === "day") return fullDay.format(storeTime(at));
  const hour = Number(at.slice(11, 13));
  return `${at.slice(11, 13)}h às ${String((hour + 1) % 24).padStart(2, "0")}h`;
}

/** Topo da escala em um número redondo, com divisões inteiras. */
export function scaleTop(highest: number) {
  if (highest <= 4) return 4;
  const size = 10 ** Math.floor(Math.log10(highest));
  const step = [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10].find(
    (factor) => factor * size >= highest && Number.isInteger((factor * size) / 4),
  );
  return step ? step * size : Math.ceil(highest / 4) * 4;
}

export type Source =
  | "INSTAGRAM"
  | "FACEBOOK"
  | "GOOGLE"
  | "WHATSAPP"
  | "TIKTOK"
  | "DIRECT"
  | "OTHER";

export const SOURCES: Record<Source, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  GOOGLE: "Google",
  WHATSAPP: "WhatsApp",
  TIKTOK: "TikTok",
  DIRECT: "Acesso direto",
  OTHER: "Outros ou desconhecidos",
};

export type Origins = {
  range: Range;
  since: string | null;
  total: number;
  previousTotal: number | null;
  sources: {
    source: Source;
    sessions: number;
    previous: number | null;
    paid: number;
    organic: number;
  }[];
  campaigns: { campaign: string; sessions: number; paid: number }[];
};

const date = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" });
export const sinceLabel = (since: string | null) =>
  since ? `Dados disponíveis desde ${date.format(new Date(since))}` : "Ainda sem visitas registradas";
