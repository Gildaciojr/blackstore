/** Preferências do aparelho que mudam como as vitrines da Home se movem e baixam fotos. */
const REDUCED = "(prefers-reduced-motion: reduce)";

export const reducedMotion = () => window.matchMedia(REDUCED).matches;

export function watchReducedMotion(notify: () => void) {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

/** Economia de dados ligada ou rede muito lenta. */
export function savesData() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  return connection?.saveData === true || /2g/.test(connection?.effectiveType ?? "");
}
