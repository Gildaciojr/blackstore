/**
 * Valor digitado em reais. "empty" é o campo deixado em branco de propósito; `null` é
 * um texto que não é um valor, e nunca pode ser tratado como vazio.
 * Aceita "129,90", "1.234,56", "129.90" e "R$ 129,90".
 */
export function parseMoney(input: string): number | "empty" | null {
  const text = input.replace(/^\s*R\$/, "").trim();
  if (text === "") return "empty";
  let normalized: string;
  if (/^(\d+|\d{1,3}(\.\d{3})+),\d{1,2}$/.test(text)) {
    normalized = text.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+(\.\d{1,2})?$/.test(text)) {
    normalized = text;
  } else {
    return null;
  }
  return Number(normalized);
}

/** Valor para exibir dentro do campo, com vírgula. */
export const moneyInput = (value: number) => value.toFixed(2).replace(".", ",");
