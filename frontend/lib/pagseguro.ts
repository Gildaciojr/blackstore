type PagSeguroEncryptCardInput = {
  publicKey: string;
  holder: string;
  number: string;
  expMonth: string;
  expYear: string;
  securityCode: string;
};

type PagSeguroEncryptCardError = {
  code: string;
  message: string;
};

type PagSeguroEncryptCardResult = {
  encryptedCard: string;
  hasErrors: boolean;
  errors?: PagSeguroEncryptCardError[];
};

type PagSeguroSdk = {
  encryptCard: (data: PagSeguroEncryptCardInput) => PagSeguroEncryptCardResult;
};

declare global {
  interface Window {
    PagSeguro?: PagSeguroSdk;
  }
}

export function normalizeCardNumber(value: string) {
  return value.replace(/\D/g, "").slice(0, 16);
}

export function formatCardNumber(value: string) {
  const digits = normalizeCardNumber(value);
  return digits.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
}

export function normalizeExpiry(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function normalizeCvv(value: string) {
  return value.replace(/\D/g, "").slice(0, 4);
}

export function normalizeInstallments(value: string) {
  const numeric = Number(value.replace(/\D/g, "") || "1");
  if (numeric < 1) return 1;
  if (numeric > 3) return 3;
  return numeric;
}

export type CardData = {
  number: string;
  name: string;
  expiry: string;
  cvv: string;
};

/** Mensagem do que falta corrigir no cartão, ou null quando está completo. */
export function validateCard(card: CardData): string | null {
  if (!card.number || !card.name || !card.expiry || !card.cvv) {
    return "Preencha todos os dados do cartão";
  }
  if (normalizeCardNumber(card.number).length < 13) return "Número do cartão inválido";
  if (!card.expiry.includes("/") || card.expiry.length !== 5) {
    return "Validade do cartão inválida";
  }
  if (card.cvv.length < 3) return "CVV inválido";
  return null;
}

function waitForPagSeguro(): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeout = 5000;
    const interval = 100;
    let elapsed = 0;

    const check = () => {
      if (window.PagSeguro) {
        resolve();
      } else {
        elapsed += interval;
        if (elapsed >= timeout) {
          reject(
            new Error(
              "O pagamento por cartão não carregou. Verifique sua conexão ou bloqueadores, atualize a página, ou pague com PIX.",
            ),
          );
        } else {
          setTimeout(check, interval);
        }
      }
    };
    check();
  });
}

/** Criptografa o cartão no navegador. Nenhum dado do cartão vai para a nossa API. */
export async function encryptCard(card: CardData): Promise<string> {
  await waitForPagSeguro();

  const publicKey = process.env.NEXT_PUBLIC_PAGBANK_PUBLIC_KEY;

  if (!window.PagSeguro) {
    throw new Error("PagSeguro não disponível");
  }

  if (!publicKey) {
    throw new Error("Pagamento por cartão indisponível no momento. Pague com PIX.");
  }

  const [month, shortYear] = card.expiry.split("/");

  if (!month || !shortYear) {
    throw new Error("Validade do cartão inválida");
  }

  const encrypted = window.PagSeguro.encryptCard({
    publicKey,
    holder: card.name.trim(),
    number: card.number.replace(/\s/g, ""),
    expMonth: month,
    expYear: `20${shortYear}`,
    securityCode: card.cvv,
  });

  if (encrypted.hasErrors) {
    throw new Error(
      encrypted.errors?.[0]?.message ?? "Erro ao gerar token do cartão",
    );
  }

  if (!encrypted.encryptedCard) {
    throw new Error("Token do cartão não retornado");
  }

  return encrypted.encryptedCard;
}
