"use client";

import { brl } from "@/lib/format";
import { useCallback, useEffect, useRef, useState } from "react";
import { isPendingItem, useCart } from "@/store/cart";
import { useAuth } from "@/store/auth";
import { notify } from "@/store/toast";
import { isValidCpf } from "@/lib/validation";
import { captureSession, CHECKOUT_PENDING_KEY } from "@/lib/session";
import CartIntegrityNotice from "@/components/cart/CartIntegrityNotice";
import PreparationNotice from "@/components/commerce/PreparationNotice";
import CheckoutPolicies from "@/components/checkout/CheckoutPolicies";
import { useCommerce } from "@/store/commerce";
import WholesaleStatus, { useWholesaleState } from "@/components/commerce/WholesaleStatus";
import { lookupCep } from "@/lib/cep";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { apiFetch } from "@/lib/api";
import {
  encryptCard,
  formatCardNumber,
  normalizeCvv,
  normalizeExpiry,
  normalizeInstallments,
  validateCard,
} from "@/lib/pagseguro";

function getCustomerId() {
  const id = localStorage.getItem("bs_customer");

  if (!id) {
    throw new Error("Usuário não autenticado");
  }

  return id;
}

const CHECKOUT_KEY_STORAGE = "bs_checkout_key";
const CHECKOUT_FINGERPRINT_STORAGE = "bs_checkout_fingerprint";

function getCheckoutKey(fingerprint: string) {
  const previousFingerprint = sessionStorage.getItem(
    CHECKOUT_FINGERPRINT_STORAGE,
  );
  const previousKey = sessionStorage.getItem(CHECKOUT_KEY_STORAGE);
  if (previousFingerprint === fingerprint && previousKey) return previousKey;

  const checkoutKey = crypto.randomUUID();
  sessionStorage.setItem(CHECKOUT_FINGERPRINT_STORAGE, fingerprint);
  sessionStorage.setItem(CHECKOUT_KEY_STORAGE, checkoutKey);
  return checkoutKey;
}

function finishCheckoutAttempt() {
  sessionStorage.removeItem(CHECKOUT_FINGERPRINT_STORAGE);
  sessionStorage.removeItem(CHECKOUT_KEY_STORAGE);
}

type Address = {
  id: string;
  name: string;
  street: string;
  number: string;
  complement?: string;
  district: string;
  city: string;
  state: string;
  zipCode: string;
};

type CustomerProfile = {
  cpf?: string | null;
  phone?: string | null;
};

type OrderResponse = {
  id: string;
  total: number;
};

type PaymentResponse = {
  id: string;
  orderId: string;
  method: string;
  status: string;
  amount: number;
  provider?: string | null;
  providerId?: string | null;
  providerRef?: string | null;
  qrCode?: string | null;
  qrCodeText?: string | null;
  cardLast4?: string | null;
  cardBrand?: string | null;
};

type PaymentPayload = {
  orderId: string;
  method: "pix" | "card";
  cardToken?: string;
  installments?: number;
  holderName?: string;
};

// Formatadores
function normalizeZipCode(value: string) {
  return value.replace(/\D/g, "").slice(0, 8);
}

// 🔥 NOVO: Formatador de CEP visual para o input do novo endereço
function formatZipCode(value: string) {
  const digits = normalizeZipCode(value);
  if (digits.length > 5) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return digits;
}

function formatCPF(value: string) {
  return value
    .replace(/\D/g, "")
    .slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

function formatPhone(value: string) {
  return value
    .replace(/\D/g, "")
    .slice(0, 11)
    .replace(/(\d{2})(\d)/, "($1) $2")
    .replace(/(\d{4,5})(\d{4})$/, "$1-$2");
}

export default function CheckoutPage() {
  const {
    items,
    clear,
    loadCart,
    subtotal,
    retailSubtotal,
    discount,
    shipping,
    total,
    zipCode,
    shippingOptions,
    selectedShipping,
    calculateShipping,
    selectShipping,
    appliedCouponCode,
    applyCoupon,
    removeCoupon,
    status: cartStatus,
    syncing,
  } = useCart();
  useRequireAuth();
  const wholesale = useWholesaleState();
  const user = useAuth((state) => state.user);
  // Trava síncrona: dois cliques no mesmo instante não criam duas tentativas.
  const submitting = useRef(false);

  // Dados Pessoais
  const [cpf, setCpf] = useState("");
  const [phone, setPhone] = useState("");

  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<string | null>(null);

  // 🔥 NOVOS ESTADOS: Controle do formulário interno de endereço e ViaCEP
  const [isAddingAddress, setIsAddingAddress] = useState(false);
  const [searchingCep, setSearchingCep] = useState(false);
  const [newAddress, setNewAddress] = useState({
    zipCode: "",
    street: "",
    number: "",
    complement: "",
    district: "",
    city: "",
    state: "",
  });

  const [payment, setPayment] = useState<"pix" | "card">("pix");
  const [loading, setLoading] = useState(false);

  const [couponCode, setCouponCode] = useState(appliedCouponCode ?? "");
  const [couponLoading, setCouponLoading] = useState(false);

  const [zip, setZip] = useState(zipCode);
  const [shippingLoading, setShippingLoading] = useState(false);

  const [cardNumber, setCardNumber] = useState("");
  const [cardName, setCardName] = useState("");
  const [cardExpiry, setCardExpiry] = useState("");
  const [cardCvv, setCardCvv] = useState("");
  const [installments, setInstallments] = useState(1);

  const [checkoutLock, setCheckoutLock] = useState(false);

  const loadProfileData = useCallback(async () => {
    try {
      const customerId = getCustomerId();
      const profile = await apiFetch<CustomerProfile>(
        `/customer/${customerId}/profile`,
      );
      if (profile.cpf) setCpf(formatCPF(profile.cpf));
      if (profile.phone) setPhone(formatPhone(profile.phone));
    } catch (err) {
      console.error("Erro ao carregar perfil:", err);
    }
  }, []);

  const loadAddresses = useCallback(async () => {
    try {
      const customerId = getCustomerId();
      const data = await apiFetch<Address[]>(`/address/${customerId}`);
      setAddresses(data);

      // Se não tem endereço, abre o formulário automaticamente
      if (data.length === 0) {
        setIsAddingAddress(true);
      }
    } catch (err) {
      console.error(err);
      setAddresses([]);
      setIsAddingAddress(true);
    }
  }, []);

  useEffect(() => {
    loadCart();
  }, [loadCart]);

  useEffect(() => {
    void loadProfileData();
    void loadAddresses();
  }, [loadProfileData, loadAddresses]);

  useEffect(() => {
    setCouponCode(appliedCouponCode ?? "");
  }, [appliedCouponCode]);

  useEffect(() => {
    setZip(zipCode);
  }, [zipCode]);

  useEffect(() => {
    if (addresses.length > 0 && !selectedAddress && !isAddingAddress) {
      setSelectedAddress(addresses[0].id);
    }
  }, [addresses, selectedAddress, isAddingAddress]);

  useEffect(() => {
    if (!selectedAddress) return;
    const currentAddress = addresses.find(
      (address) => address.id === selectedAddress,
    );
    if (!currentAddress?.zipCode) return;

    const normalizedAddressZip = normalizeZipCode(currentAddress.zipCode);
    const normalizedCurrentZip = normalizeZipCode(zip);

    if (
      normalizedAddressZip.length === 8 &&
      normalizedAddressZip !== normalizedCurrentZip
    ) {
      setZip(normalizedAddressZip);
    }
  }, [selectedAddress, addresses, zip]);

  useEffect(() => {
    const normalizedZip = normalizeZipCode(zip);
    if (normalizedZip.length !== 8) return;

    void (async () => {
      try {
        setShippingLoading(true);
        await calculateShipping(normalizedZip);
      } catch (err) {
        console.error("Erro ao calcular frete automaticamente:", err);
      } finally {
        setShippingLoading(false);
      }
    })();
  }, [zip, calculateShipping]);

  // O frete mostrado só vale para o CEP do endereço selecionado.
  const addressZip = normalizeZipCode(
    addresses.find((address) => address.id === selectedAddress)?.zipCode ?? "",
  );
  const shippingBelongsToAddress = !selectedAddress || addressZip === zipCode;
  const visibleShippingOptions = shippingBelongsToAddress ? shippingOptions : [];
  const activeShipping = shippingBelongsToAddress ? selectedShipping : null;
  const hasPendingItems = Boolean(user) && items.some(isPendingItem);
  const blockedByCart = cartStatus !== "ready" || syncing || hasPendingItems;

  // 🔥 INTEGRAÇÃO VIACEP
  async function handleCepSearch(value: string) {
    const formatted = formatZipCode(value);
    setNewAddress((prev) => ({ ...prev, zipCode: formatted }));

    const cleanCep = normalizeZipCode(value);
    if (cleanCep.length === 8) {
      setSearchingCep(true);
      try {
        const found = await lookupCep(cleanCep);

        if (found) {
          // Resposta de um CEP que já foi trocado é ignorada.
          setNewAddress((prev) =>
            normalizeZipCode(prev.zipCode) === cleanCep ? { ...prev, ...found } : prev,
          );
        } else {
          notify.info("CEP não encontrado. Confira os números ou preencha o endereço.");
        }
      } catch (e) {
        console.error("Erro ViaCEP:", e);
        notify.info("Não foi possível consultar o CEP. Preencha o endereço manualmente.");
      } finally {
        setSearchingCep(false);
      }
    }
  }

  // 🔥 SALVAR NOVO ENDEREÇO
  async function handleSaveNewAddress() {
    if (loading) {
      return;
    }

    const normalizedZipCode = normalizeZipCode(newAddress.zipCode);

    const normalizedState = newAddress.state.trim().toUpperCase();

    if (
      !normalizedZipCode ||
      !newAddress.street.trim() ||
      !newAddress.number.trim() ||
      !newAddress.district.trim() ||
      !newAddress.city.trim() ||
      !normalizedState
    ) {
      notify.error("Preencha todos os campos obrigatórios do endereço.");
      return;
    }

    if (normalizedZipCode.length !== 8) {
      notify.error("Digite um CEP válido com 8 números.");
      return;
    }

    if (normalizedState.length !== 2) {
      notify.error("Selecione uma UF válida.");
      return;
    }

    try {
      setLoading(true);

      const customerId = getCustomerId();

      const payload = {
        name: "Principal",
        street: newAddress.street.trim(),
        number: newAddress.number.trim(),
        complement: newAddress.complement.trim() || undefined,
        district: newAddress.district.trim(),
        city: newAddress.city.trim(),
        state: normalizedState,
        zipCode: normalizedZipCode,
        customerId,
      };

      const saved = await apiFetch<Address>("/address", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      await loadAddresses();

      setIsAddingAddress(false);
      setSelectedAddress(saved.id);

      setNewAddress({
        zipCode: "",
        street: "",
        number: "",
        complement: "",
        district: "",
        city: "",
        state: "",
      });
    } catch (error) {
      console.error("Erro ao salvar endereço:", error);

      notify.error(
        error instanceof Error
          ? error.message
          : "Erro ao salvar endereço. Verifique os dados.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleApplyCoupon() {
    if (!couponCode.trim()) return;

    try {
      setCouponLoading(true);
      await applyCoupon(couponCode);
    } catch (err) {
      setCouponCode("");
      notify.error(err instanceof Error ? err.message : "Erro ao aplicar cupom");
    } finally {
      setCouponLoading(false);
    }
  }

  async function handleCalculateShipping() {
    const normalizedZip = normalizeZipCode(zip);

    if (!normalizedZip) {
      notify.error("Digite seu CEP");
      return;
    }

    if (normalizedZip.length !== 8) {
      notify.error("Digite um CEP válido");
      return;
    }

    try {
      setShippingLoading(true);
      await calculateShipping(normalizedZip);
    } catch {
      notify.error("Erro ao calcular frete");
    } finally {
      setShippingLoading(false);
    }
  }

  async function handleCheckout() {
    if (loading || checkoutLock || submitting.current) return;

    if (blockedByCart) {
      notify.error(
        hasPendingItems
          ? "Sincronize ou remova os itens pendentes antes de finalizar."
          : "Aguarde a sacola terminar de carregar.",
      );
      return;
    }

    if (wholesale.blocked || items.some((item) => item.available === 0)) {
      notify.error(
        wholesale.blocked
          ? "Complete o mínimo do atacado ou escolha comprar essas peças no varejo."
          : "Remova os itens indisponíveis antes de finalizar.",
      );
      return;
    }

    const cleanCpf = cpf.replace(/\D/g, "");
    const cleanPhone = phone.replace(/\D/g, "");

    if (!isValidCpf(cleanCpf)) {
      notify.error("Por favor, preencha um CPF válido.");
      return;
    }

    if (cleanPhone.length < 10) {
      notify.error("Por favor, preencha um telefone válido com DDD.");
      return;
    }

    if (!items.length) {
      notify.error("Seu carrinho está vazio");
      return;
    }

    if (!selectedAddress) {
      notify.error("Selecione um endereço");
      return;
    }

    if (!activeShipping) {
      notify.error("Selecione o frete");
      return;
    }

    const card = {
      number: cardNumber,
      name: cardName,
      expiry: cardExpiry,
      cvv: cardCvv,
    };

    if (payment === "card") {
      const cardProblem = validateCard(card);
      if (cardProblem) {
        notify.error(cardProblem);
        return;
      }
    }

    let customerId: string;
    let redirecting = false;

    try {
      customerId = getCustomerId();
    } catch {
      notify.error("Sessão inválida. Faça login novamente.");
      return;
    }

    let createdOrderId: string | null = null;
    submitting.current = true;
    // Se a conta mudar no meio, nada de uma é aplicado à outra.
    const sameSession = captureSession();
    const assertSameSession = () => {
      if (!sameSession()) {
        throw new Error("A conta mudou durante a compra. Confira a sacola e tente de novo.");
      }
    };

    try {
      setLoading(true);
      setCheckoutLock(true);

      // O cartão é criptografado antes de qualquer pedido: se o SDK falhar,
      // nada é criado e o carrinho fica como está.
      const cardToken = payment === "card" ? await encryptCard(card) : null;

      const checkoutFingerprint = JSON.stringify({
        customerId,
        addressId: selectedAddress,
        shipping: activeShipping,
        couponCode: appliedCouponCode ?? null,
        payment,
        items: items.map((item) => ({
          cartItemId: item.cartItemId,
          productId: item.id,
          variantId: item.variantId ?? null,
          quantity: item.quantity,
          channel: item.channel ?? "RETAIL",
        })),
      });
      const checkoutKey = getCheckoutKey(checkoutFingerprint);

      // 1. Atualizar perfil com CPF e Telefone (Exigência PagBank)
      await apiFetch(`/customer/${customerId}/profile`, {
        method: "PATCH",
        body: JSON.stringify({ cpf: cleanCpf, phone: cleanPhone }),
      });

      assertSameSession();

      // 2. Criar Pedido
      // Se a resposta se perder, a sacola e o checkout avisam para conferir os pedidos.
      localStorage.setItem(CHECKOUT_PENDING_KEY, checkoutKey);
      const order = await apiFetch<OrderResponse>("/orders/checkout", {
        method: "POST",
        body: JSON.stringify({
          checkoutKey,
          customerId,
          addressId: selectedAddress,
          shippingPrice: activeShipping.price,
          shippingMethod: activeShipping.method,
          shippingName: activeShipping.name,
          shippingDeadline: activeShipping.deadline,
          // Cupom vale só para peças de varejo.
          couponCode: retailSubtotal() > 0 ? (appliedCouponCode ?? undefined) : undefined,
          // O pedido só nasce se for igual ao que está na tela.
          expectedItems: items.map((item) => ({
            productId: item.id,
            variantId: item.variantId ?? undefined,
            quantity: item.quantity,
            channel: item.channel ?? "RETAIL",
          })),
          expectedTotal: Number(total().toFixed(2)),
          expectedPreparationMinDays: useCommerce.getState().rules?.preparationMinDays,
          expectedPreparationMaxDays: useCommerce.getState().rules?.preparationMaxDays,
        }),
      });

      if (!order?.id) {
        throw new Error("Falha ao criar pedido");
      }
      assertSameSession();
      createdOrderId = order.id;
      localStorage.removeItem(CHECKOUT_PENDING_KEY);

      // 3. Processar Pagamento
      const payload: PaymentPayload = {
        orderId: order.id,
        method: payment,
      };

      if (cardToken) {
        payload.cardToken = cardToken;
        payload.installments = installments;
        payload.holderName = cardName.trim();
      }

      const paymentData = await apiFetch<PaymentResponse>("/payment", {
        method: "POST",
        body: JSON.stringify(payload),
      });

      if (!paymentData?.orderId) {
        throw new Error("Falha ao criar pagamento");
      }
      assertSameSession();

      clear();
      finishCheckoutAttempt();
      redirecting = true;

      setTimeout(() => {
        window.location.href = `/payment/${paymentData.orderId}`;
      }, 1200);

      return;
    } catch (err) {
      console.error(err);
      const message =
        err instanceof Error ? err.message : "Erro ao finalizar checkout";

      // Trocou de conta: só a tela é liberada; sacola e marcas da outra ficam intactas.
      if (!sameSession()) {
        finishCheckoutAttempt();
        notify.error("A conta mudou durante a compra. Confira a sacola.");
        setCheckoutLock(false);
        return;
      }

      // O pedido já existe: a recuperação acontece nele, sem refazer a compra.
      if (createdOrderId) {
        clear();
        finishCheckoutAttempt();
        redirecting = true;
        sessionStorage.setItem(`bs_payment_notice:${createdOrderId}`, message);
        window.location.href = `/payment/${createdOrderId}`;
        return;
      }

      notify.error(message);

      // Recusa da API é definitiva; só falha de conexão deixa o resultado em aberto.
      if (!/Sem conexão|demorou para responder/.test(message)) {
        localStorage.removeItem(CHECKOUT_PENDING_KEY);
        // A tela volta a mostrar a sacola que está de fato na conta.
        void loadCart();
        // Mínimo, desconto ou prazo podem ter mudado durante a compra.
        void useCommerce.getState().load();
      }

      // Frete recusado pelo servidor: busca as opções atuais do endereço.
      // O carrinho é mantido e nenhum pedido foi criado.
      if (/frete|método de entrega/i.test(message)) {
        const address = addresses.find((item) => item.id === selectedAddress);

        if (address) {
          try {
            await calculateShipping(normalizeZipCode(address.zipCode));
            // Mantém o método que o cliente tinha escolhido, se ainda existir.
            if (selectedShipping) selectShipping(selectedShipping.method);
          } catch (shippingError) {
            console.error("Erro ao atualizar o frete:", shippingError);
          }
        }
      }

      setCheckoutLock(false);
      setLoading(false);
    } finally {
      if (!redirecting) {
        submitting.current = false;
        setLoading(false);
      }
    }
  }

  const subtotalValue = subtotal();
  const discountValue = discount();
  const shippingValue = shipping();
  const totalValue = total();

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 md:px-8 pt-4 md:pt-8 pb-24 sm:pb-28 md:pb-32">
      <p className="text-white/65 uppercase text-[11px] sm:text-xs tracking-[0.18em] sm:tracking-[0.18em] mb-4">
        Checkout seguro
      </p>

      <h1 className="bs-heading mb-5">
        Finalizar compra
      </h1>

      <CartIntegrityNotice />

      <nav aria-label="Etapas da compra" className="mb-8 sm:mb-10">
        <ol className="grid grid-cols-4 gap-2">
          {["Dados", "Endereço", "Frete", "Pagamento"].map((label, index) => (
            <li key={label}>
              <a
                href={`#passo-${index + 1}`}
                className="flex min-h-11 flex-col justify-center border-t-2 border-[var(--gold)]/50 pt-2 text-[11px] sm:text-xs text-white/75 hover:border-[var(--gold)] hover:text-white"
              >
                <span className="text-[var(--gold)]">{index + 1}</span>
                <span className="truncate">{label}</span>
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 md:gap-10 lg:gap-12">
        <div className="lg:col-span-2 space-y-10 sm:space-y-12 md:space-y-14">
          {/* DADOS PESSOAIS */}
          <div>
            <h2 id="passo-1" className="flex items-center gap-3 uppercase tracking-widest text-xs mb-6">
              <span aria-hidden className="bs-step">1</span>
              Dados pessoais
            </h2>
            <div className="rounded-xl border border-white/10 p-4 sm:p-5 bg-black/40 backdrop-blur-xl">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="checkout-cpf" className="block text-[11px] uppercase tracking-widest text-white/65 mb-2">
                    CPF
                  </label>
                  <input
                    id="checkout-cpf"
                    autoComplete="off"
                    value={cpf}
                    onChange={(e) => setCpf(formatCPF(e.target.value))}
                    placeholder="000.000.000-00"
                    className="w-full bg-black border border-white/20 p-3 rounded-md text-sm"
                    inputMode="numeric"
                  />
                </div>
                <div>
                  <label htmlFor="checkout-phone" className="block text-[11px] uppercase tracking-widest text-white/65 mb-2">
                    Telefone
                  </label>
                  <input
                    id="checkout-phone"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(formatPhone(e.target.value))}
                    placeholder="(00) 00000-0000"
                    className="w-full bg-black border border-white/20 p-3 rounded-md text-sm"
                    inputMode="numeric"
                  />
                </div>
              </div>
              <p className="text-[11px] text-white/60 mt-3">
                * Dados obrigatórios para emissão de nota fiscal e segurança do
                pagamento.
              </p>
            </div>
          </div>

          {/* ENDEREÇO DE ENTREGA */}
          <div>
            <div
              className="
      mb-6
      flex
      flex-col
      gap-3
      sm:flex-row
      sm:items-center
      sm:justify-between
    "
            >
              <h2 id="passo-2" className="flex items-center gap-3 uppercase tracking-widest text-xs">
              <span aria-hidden className="bs-step">2</span>
              Endereço de entrega
            </h2>

              {addresses.length > 0 && !isAddingAddress && (
                <button
                  type="button"
                  onClick={() => setIsAddingAddress(true)}
                  className="
          self-start
          text-[11px]
          uppercase
          tracking-widest
          text-[var(--gold)]
          transition-colors
          hover:text-[var(--gold)]/80
          sm:self-auto
        "
                >
                  + Adicionar Novo
                </button>
              )}
            </div>

            {isAddingAddress ? (
              <div
                className="
        rounded-xl
        border
        border-[var(--gold)]/30
        bg-[var(--gold)]/5
        p-4
        backdrop-blur-xl
        sm:p-5
      "
              >
                {/* ORIENTAÇÃO DOS CAMPOS */}
                <div
                  className="
          mb-5
          flex
          flex-col
          gap-2
          sm:flex-row
          sm:items-start
          sm:justify-between
          sm:gap-4
        "
                >
                  <p className="text-xs leading-relaxed text-white/65">
                    Informe o endereço que será utilizado para a entrega do
                    pedido.
                  </p>

                  <p
                    className="
            shrink-0
            text-[11px]
            uppercase
            tracking-[0.16em]
            text-white/60
            sm:text-[11px]
          "
                  >
                    <span className="text-[var(--gold)]">*</span> Campos
                    obrigatórios
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {/* CEP */}
                  <div className="min-w-0 sm:col-span-2">
                    <div
                      className="
              flex
              flex-col
              gap-2
              sm:flex-row
              sm:items-end
              sm:gap-4
            "
                    >
                      <div className="min-w-0 flex-1">
                        <label
                          htmlFor="checkout-address-zip-code"
                          className="
                  mb-2
                  block
                  text-[11px]
                  uppercase
                  tracking-widest
                  text-[var(--gold)]/80
                "
                        >
                          CEP <span className="text-[var(--gold)]">*</span>
                        </label>

                        <input
                          id="checkout-address-zip-code"
                          type="text"
                          required
                          aria-required="true"
                          autoComplete="postal-code"
                          inputMode="numeric"
                          maxLength={9}
                          value={newAddress.zipCode}
                          onChange={(e) => handleCepSearch(e.target.value)}
                          placeholder="00000-000"
                          className="
                  w-full
                  min-w-0
                  rounded-md
                  border
                  border-white/20
                  bg-black
                  p-3
                  text-sm
                  text-white
                  outline-none
                  transition-colors
                  placeholder:text-white/45
                  focus:border-[var(--gold)]
                "
                        />
                      </div>

                      {searchingCep && (
                        <div
                          className="
                  flex
                  min-h-5
                  items-center
                  text-xs
                  text-[var(--gold)]
                  sm:mb-3
                "
                          aria-live="polite"
                        >
                          <span className="animate-pulse">Buscando CEP...</span>
                        </div>
                      )}
                    </div>

                    <p className="mt-1.5 text-[11px] leading-relaxed text-white/60">
                      Digite os 8 números do CEP. Rua, bairro, cidade e UF serão
                      preenchidos automaticamente quando disponíveis.
                    </p>
                  </div>

                  {/* RUA / AVENIDA */}
                  <div className="min-w-0 sm:col-span-2">
                    <label
                      htmlFor="checkout-address-street"
                      className="
              mb-2
              block
              text-[11px]
              uppercase
              tracking-widest
              text-white/65
            "
                    >
                      Rua / Avenida{" "}
                      <span className="text-[var(--gold)]">*</span>
                    </label>

                    <input
                      id="checkout-address-street"
                      type="text"
                      required
                      aria-required="true"
                      autoComplete="address-line1"
                      value={newAddress.street}
                      onChange={(e) =>
                        setNewAddress((prev) => ({
                          ...prev,
                          street: e.target.value,
                        }))
                      }
                      placeholder="Ex: Avenida Paulista"
                      className="
              w-full
              min-w-0
              rounded-md
              border
              border-white/20
              bg-black
              p-3
              text-sm
              text-white
              outline-none
              transition-colors
              placeholder:text-white/45
              focus:border-[var(--gold)]
            "
                    />
                  </div>

                  {/* NÚMERO */}
                  <div className="min-w-0">
                    <label
                      htmlFor="checkout-address-number"
                      className="
              mb-2
              block
              text-[11px]
              uppercase
              tracking-widest
              text-white/65
            "
                    >
                      Número <span className="text-[var(--gold)]">*</span>
                    </label>

                    <input
                      id="checkout-address-number"
                      type="text"
                      required
                      aria-required="true"
                      value={newAddress.number}
                      onChange={(e) =>
                        setNewAddress((prev) => ({
                          ...prev,
                          number: e.target.value,
                        }))
                      }
                      placeholder="Ex: 1000"
                      className="
              w-full
              min-w-0
              rounded-md
              border
              border-white/20
              bg-black
              p-3
              text-sm
              text-white
              outline-none
              transition-colors
              placeholder:text-white/45
              focus:border-[var(--gold)]
            "
                    />
                  </div>

                  {/* COMPLEMENTO */}
                  <div className="min-w-0">
                    <label
                      htmlFor="checkout-address-complement"
                      className="
              mb-2
              block
              text-[11px]
              uppercase
              tracking-widest
              text-white/65
            "
                    >
                      Complemento{" "}
                      <span
                        className="
                normal-case
                tracking-normal
                text-white/60
              "
                      >
                        (opcional)
                      </span>
                    </label>

                    <input
                      id="checkout-address-complement"
                      type="text"
                      autoComplete="address-line2"
                      value={newAddress.complement}
                      onChange={(e) =>
                        setNewAddress((prev) => ({
                          ...prev,
                          complement: e.target.value,
                        }))
                      }
                      placeholder="Ex: Apto 42, Bloco B"
                      className="
              w-full
              min-w-0
              rounded-md
              border
              border-white/20
              bg-black
              p-3
              text-sm
              text-white
              outline-none
              transition-colors
              placeholder:text-white/45
              focus:border-[var(--gold)]
            "
                    />
                  </div>

                  {/* BAIRRO */}
                  <div className="min-w-0">
                    <label
                      htmlFor="checkout-address-district"
                      className="
              mb-2
              block
              text-[11px]
              uppercase
              tracking-widest
              text-white/65
            "
                    >
                      Bairro <span className="text-[var(--gold)]">*</span>
                    </label>

                    <input
                      id="checkout-address-district"
                      type="text"
                      required
                      aria-required="true"
                      value={newAddress.district}
                      onChange={(e) =>
                        setNewAddress((prev) => ({
                          ...prev,
                          district: e.target.value,
                        }))
                      }
                      placeholder="Digite o bairro"
                      className="
              w-full
              min-w-0
              rounded-md
              border
              border-white/20
              bg-black
              p-3
              text-sm
              text-white
              outline-none
              transition-colors
              placeholder:text-white/45
              focus:border-[var(--gold)]
            "
                    />
                  </div>

                  {/* CIDADE + UF */}
                  <div
                    className="
            grid
            min-w-0
            grid-cols-1
            gap-4
            min-[420px]:grid-cols-[minmax(0,1fr)_92px]
            sm:gap-2
          "
                  >
                    {/* CIDADE */}
                    <div className="min-w-0">
                      <label
                        htmlFor="checkout-address-city"
                        className="
                mb-2
                block
                text-[11px]
                uppercase
                tracking-widest
                text-white/65
              "
                      >
                        Cidade <span className="text-[var(--gold)]">*</span>
                      </label>

                      <input
                        id="checkout-address-city"
                        type="text"
                        required
                        aria-required="true"
                        autoComplete="address-level2"
                        value={newAddress.city}
                        onChange={(e) =>
                          setNewAddress((prev) => ({
                            ...prev,
                            city: e.target.value,
                          }))
                        }
                        placeholder="Digite a cidade"
                        className="
                w-full
                min-w-0
                rounded-md
                border
                border-white/20
                bg-black
                p-3
                text-sm
                text-white
                outline-none
                transition-colors
                placeholder:text-white/45
                focus:border-[var(--gold)]
              "
                      />
                    </div>

                    {/* UF */}
                    <div className="min-w-0">
                      <label
                        htmlFor="checkout-address-state"
                        className="
                mb-2
                block
                text-[11px]
                uppercase
                tracking-widest
                text-white/65
              "
                      >
                        UF <span className="text-[var(--gold)]">*</span>
                      </label>

                      <select
                        id="checkout-address-state"
                        required
                        aria-required="true"
                        autoComplete="address-level1"
                        value={newAddress.state}
                        onChange={(e) =>
                          setNewAddress((prev) => ({
                            ...prev,
                            state: e.target.value,
                          }))
                        }
                        className="
                h-[46px]
                w-full
                min-w-0
                rounded-md
                border
                border-white/20
                bg-black
                px-3
                text-sm
                text-white
                outline-none
                transition-colors
                focus:border-[var(--gold)]
              "
                      >
                        <option value="">UF</option>

                        {[
                          "AC",
                          "AL",
                          "AP",
                          "AM",
                          "BA",
                          "CE",
                          "DF",
                          "ES",
                          "GO",
                          "MA",
                          "MT",
                          "MS",
                          "MG",
                          "PA",
                          "PB",
                          "PR",
                          "PE",
                          "PI",
                          "RJ",
                          "RN",
                          "RS",
                          "RO",
                          "RR",
                          "SC",
                          "SP",
                          "SE",
                          "TO",
                        ].map((uf) => (
                          <option key={uf} value={uf}>
                            {uf}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* AÇÕES */}
                <div
                  className="
          mt-6
          flex
          flex-col
          gap-3
          sm:flex-row
          sm:items-center
        "
                >
                  <button
                    type="button"
                    onClick={handleSaveNewAddress}
                    disabled={loading || searchingCep}
                    className="
            w-full
            rounded-md
            bg-[var(--gold)]
            px-6
            py-3
            text-[11px]
            font-semibold
            uppercase
            tracking-[0.2em]
            text-black
            transition-all
            hover:scale-[1.02]
            active:scale-[0.98]
            disabled:cursor-not-allowed
            disabled:opacity-50
            disabled:hover:scale-100
            sm:w-auto
            sm:text-xs
            sm:tracking-widest
          "
                  >
                    {loading
                      ? "Salvando..."
                      : searchingCep
                        ? "Buscando CEP..."
                        : "Salvar Endereço"}
                  </button>

                  {addresses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setIsAddingAddress(false)}
                      disabled={loading}
                      className="
              w-full
              rounded-md
              border
              border-white/20
              px-6
              py-3
              text-[11px]
              uppercase
              tracking-[0.2em]
              text-white
              transition-colors
              hover:border-white/50
              disabled:cursor-not-allowed
              disabled:opacity-50
              sm:w-auto
              sm:text-xs
              sm:tracking-widest
            "
                    >
                      Cancelar
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {addresses.map((address) => {
                  const isSelected = selectedAddress === address.id;

                  return (
                    <button
                      key={address.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setSelectedAddress(address.id)}
                      className={`
              w-full
              rounded-xl
              border
              p-4
              text-left
              transition
              sm:p-5
              ${
                isSelected
                  ? "border-[var(--gold)] bg-white/[0.03]"
                  : "border-white/10 bg-white/[0.01] hover:border-white/30"
              }
            `}
                    >
                      <div
                        className="
                flex
                items-start
                justify-between
                gap-4
              "
                      >
                        <div className="min-w-0">
                          <p className="break-words text-sm text-white/90">
                            {address.street}, {address.number}
                          </p>

                          {address.complement && (
                            <p className="mt-1 break-words text-xs text-white/60">
                              {address.complement}
                            </p>
                          )}

                          <p className="mt-1 break-words text-xs text-white/60">
                            {address.district} - {address.city} -{" "}
                            {address.state}
                          </p>

                          <p className="mt-1 text-xs text-white/60">
                            CEP {address.zipCode}
                          </p>
                        </div>

                        <div
                          className={`
                  mt-0.5
                  flex
                  h-4
                  w-4
                  shrink-0
                  items-center
                  justify-center
                  rounded-full
                  border
                  ${isSelected ? "border-[var(--gold)]" : "border-white/30"}
                `}
                          aria-hidden="true"
                        >
                          {isSelected && (
                            <span className="h-2 w-2 rounded-full bg-[var(--gold)]" />
                          )}
                        </div>
                      </div>

                      {isSelected && (
                        <p
                          className="
                  mt-3
                  text-[11px]
                  uppercase
                  tracking-[0.2em]
                  text-[var(--gold)]
                "
                        >
                          Endereço selecionado
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* FRETE */}
          <div>
            <h2 id="passo-3" className="flex items-center gap-3 uppercase tracking-widest text-xs mb-6">
              <span aria-hidden className="bs-step">3</span>
              Frete
            </h2>

            <div className="rounded-xl border border-white/10 p-4 sm:p-5 bg-black/40 backdrop-blur-xl">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  value={zip}
                  onChange={(e) =>
                    setZip(e.target.value.replace(/\D/g, "").slice(0, 8))
                  }
                  placeholder="Digite seu CEP"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  aria-label="CEP de entrega"
                  className="flex-1 border border-white/10 p-3 bg-black rounded-md text-sm"
                />

                <button
                  onClick={handleCalculateShipping}
                  disabled={shippingLoading}
                  className="px-6 py-3 bg-[var(--gold)] text-black rounded-md text-sm sm:text-base"
                >
                  {shippingLoading ? "Calculando..." : "Calcular frete"}
                </button>
              </div>

              {shippingLoading && (
                <p className="text-xs text-white/65 mt-3">
                  Buscando opções de frete...
                </p>
              )}

              {visibleShippingOptions.length > 0 && (
                <div className="mt-4 space-y-3">
                  {visibleShippingOptions.map((option) => (
                    <button
                      key={option.method}
                      onClick={() => selectShipping(option.method)}
                      className={`
                        w-full text-left p-4 rounded-xl border transition
                        ${
                          activeShipping?.method === option.method
                            ? "border-[var(--gold)] bg-white/[0.02]"
                            : "border-white/10 hover:border-white/30"
                        }
                      `}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                          <p className="text-sm sm:text-base">{option.name}</p>
                          <p className="text-xs text-white/60">
                            Prazo: {option.deadline}
                          </p>
                        </div>

                        <p className="text-sm sm:text-base text-[var(--gold)]">
                          {brl(option.price)}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* PAGAMENTO */}
          <div>
            <h2 id="passo-4" className="flex items-center gap-3 uppercase tracking-widest text-xs mb-6">
              <span aria-hidden className="bs-step">4</span>
              Forma de pagamento
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <button
                onClick={() => setPayment("pix")}
                className={`p-5 sm:p-6 rounded-xl border transition text-left ${
                  payment === "pix"
                    ? "border-[var(--gold)] bg-white/[0.02]"
                    : "border-white/10"
                }`}
              >
                <p className="uppercase tracking-widest text-xs mb-2">PIX</p>
                <p className="text-white/60 text-sm">
                  Pagamento instantâneo com QR Code e código copia e cola.
                </p>
              </button>

              <button
                onClick={() => setPayment("card")}
                className={`p-5 sm:p-6 rounded-xl border transition text-left ${
                  payment === "card"
                    ? "border-[var(--gold)] bg-white/[0.02]"
                    : "border-white/10"
                }`}
              >
                <p className="uppercase tracking-widest text-xs mb-2">Cartão</p>
                <p className="text-white/60 text-sm">Integração via PagBank.</p>
              </button>
            </div>

            {payment === "card" && (
              <div className="mt-6 space-y-4">
                <input
                  placeholder="Número do cartão"
                  value={cardNumber}
                  onChange={(e) =>
                    setCardNumber(formatCardNumber(e.target.value))
                  }
                  className="w-full h-11 px-4 bg-black/60 border border-white/15 rounded-md"
                  inputMode="numeric"
                  autoComplete="cc-number"
                />

                <input
                  placeholder="Nome no cartão"
                  value={cardName}
                  onChange={(e) => setCardName(e.target.value)}
                  className="w-full h-11 px-4 bg-black/60 border border-white/15 rounded-md"
                  autoComplete="cc-name"
                />

                <div className="grid grid-cols-2 gap-3">
                  <input
                    placeholder="MM/AA"
                    value={cardExpiry}
                    onChange={(e) =>
                      setCardExpiry(normalizeExpiry(e.target.value))
                    }
                    className="p-3 bg-black border border-white/10 rounded-md"
                    inputMode="numeric"
                    autoComplete="cc-exp"
                  />

                  <input
                    placeholder="CVV"
                    value={cardCvv}
                    onChange={(e) => setCardCvv(normalizeCvv(e.target.value))}
                    className="p-3 bg-black border border-white/10 rounded-md"
                    inputMode="numeric"
                    autoComplete="cc-csc"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-widest text-white/65 mb-2">
                    Parcelamento
                  </label>

                  <select
                    value={installments}
                    onChange={(e) =>
                      setInstallments(normalizeInstallments(e.target.value))
                    }
                    className="w-full p-3 bg-black border border-white/10 rounded-md text-sm"
                  >
                    <option value={1}>1x sem juros</option>
                    <option value={2}>2x sem juros</option>
                    <option value={3}>3x sem juros</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* CUPOM */}
          <div>
            <h2 className="uppercase tracking-widest text-xs mb-6">
              Cupom de desconto
            </h2>

            <div className="rounded-xl border border-white/10 p-4 sm:p-5 bg-black/40 backdrop-blur-xl">
              <p className="text-[11px] uppercase tracking-widest text-white/65 mb-2">
                Possui um cupom?
              </p>

              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  placeholder="Digite seu cupom"
                  className={`
                    flex-1 px-4 py-3 text-sm rounded-md bg-black border transition
                    ${
                      appliedCouponCode
                        ? "border-green-500 text-green-400"
                        : "border-white/20 focus:border-[var(--gold)]"
                    }
                  `}
                  disabled={!!appliedCouponCode}
                />

                {!appliedCouponCode ? (
                  <button
                    onClick={handleApplyCoupon}
                    disabled={couponLoading}
                    className="
                      px-6 py-3 text-xs uppercase tracking-widest
                      bg-[var(--gold)] text-black rounded-md
                      hover:scale-105 active:scale-95 transition
                    "
                  >
                    {couponLoading ? "Validando..." : "Aplicar"}
                  </button>
                ) : (
                  <button
                    onClick={removeCoupon}
                    className="
                      px-6 py-3 text-xs uppercase tracking-widest
                      border border-white/20 rounded-md
                      hover:border-red-400 hover:text-red-400 transition
                    "
                  >
                    Remover
                  </button>
                )}
              </div>

              {appliedCouponCode && (
                <div className="mt-4 p-3 rounded-md border border-green-500/30 bg-green-500/10">
                  <p className="text-green-400 text-sm">
                    Cupom <strong>{appliedCouponCode}</strong> aplicado
                  </p>

                  <p className="text-xs text-green-300 mt-1">
                    Você economizou {brl(discountValue)}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>{" "}
        {/* FECHA COLUNA */}
        <div className="lg:col-span-1">
          <div className="lg:sticky lg:top-28 p-5 sm:p-6 md:p-8 border border-white/10 rounded-2xl bg-black/40 backdrop-blur-xl">
            <h2 className="uppercase tracking-widest text-xs mb-6">
              Resumo do pedido
            </h2>

            {/* O que será pedido, para conferir antes de finalizar. */}
            <ul aria-label="Itens do pedido" className="mb-5 space-y-2 border-b border-white/10 pb-4 text-sm">
              {items.map((item) => (
                <li key={item.cartItemId} className="flex justify-between gap-3">
                  <span className="min-w-0 break-words text-white/80">
                    {item.quantity} × {item.name}
                    {item.size ? ` (tamanho ${item.size})` : ""}
                    {item.channel === "WHOLESALE" && (
                      <span className="text-[var(--gold)]"> · atacado</span>
                    )}
                  </span>
                  <span className="shrink-0 text-white/65">
                    {brl(item.price * item.quantity)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mb-4">
              <WholesaleStatus />
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-white/70">
                <span>Subtotal</span>
                <span>{brl(subtotalValue)}</span>
              </div>

              <div className="flex justify-between text-white/70">
                <span>Frete</span>
                <span>{activeShipping ? brl(shippingValue) : "A calcular"}</span>
              </div>

              {discountValue > 0 && (
                <div className="flex flex-col gap-1 p-3 rounded-lg bg-green-500/10 border border-green-500/20">
                  <div className="flex justify-between text-green-400 text-sm">
                    <span>Desconto aplicado</span>
                    <span>- {brl(discountValue)}</span>
                  </div>

                  <div className="flex justify-between text-[11px] uppercase tracking-widest text-green-300/80">
                    <span>Cupom</span>
                    <span>{appliedCouponCode}</span>
                  </div>
                </div>
              )}

              <div className="flex items-baseline justify-between text-lg border-t border-white/15 pt-4">
                <span>Total</span>
                <span className="text-2xl text-[var(--gold)] font-semibold">
                  {brl(totalValue)}
                </span>
              </div>
            </div>

            <PreparationNotice className="mt-5" />

            <button
              onClick={handleCheckout}
              disabled={
                loading ||
                checkoutLock ||
                !selectedAddress ||
                !activeShipping ||
                blockedByCart ||
                wholesale.blocked ||
                items.length === 0
              }
              className={`
                relative w-full mt-8 py-4 rounded-full text-xs tracking-[0.18em] uppercase
                transition-all duration-300 overflow-hidden
                ${
                  loading ||
                  checkoutLock ||
                  !selectedAddress ||
                  !activeShipping ||
                  blockedByCart ||
                  wholesale.blocked ||
                  items.length === 0
                    ? "bg-[var(--gold)] opacity-50 cursor-not-allowed"
                    : "bg-[var(--gold)] text-black hover:scale-[1.02] active:scale-[0.98]"
                }
              `}
            >
              <span
                className={`
                  transition-opacity duration-200
                  ${loading ? "opacity-0" : "opacity-100"}
                `}
              >
                Finalizar compra
              </span>

              {loading && (
                <div className="absolute inset-0 flex items-center justify-center gap-2">
                  <div className="w-2 h-2 bg-black rounded-full animate-bounce" />
                  <div className="w-2 h-2 bg-black rounded-full animate-bounce delay-150" />
                  <div className="w-2 h-2 bg-black rounded-full animate-bounce delay-300" />
                </div>
              )}
            </button>

            <CheckoutPolicies />
          </div>
        </div>
      </div>

      {loading && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xl flex items-center justify-center">
          <div className="flex flex-col items-center gap-6">
            <div className="w-14 h-14 border-2 border-[var(--gold)] border-t-transparent rounded-full animate-spin" />

            <p className="text-xs uppercase tracking-[0.18em] text-white/60">
              Processando pedido
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
