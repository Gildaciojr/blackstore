export type CepAddress = {
  street: string;
  district: string;
  city: string;
  state: string;
};

/** Consulta o ViaCEP. Devolve null quando o CEP não existe. */
export async function lookupCep(cep: string): Promise<CepAddress | null> {
  const response = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Consulta de CEP indisponível");

  const data: unknown = await response.json();
  if (typeof data !== "object" || data === null) return null;
  const { erro, logradouro, bairro, localidade, uf } = data as Record<string, unknown>;
  if (erro) return null;

  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    street: text(logradouro),
    district: text(bairro),
    city: text(localidade),
    state: text(uf),
  };
}
