import Link from "next/link";
import { Gem, Handshake, ShoppingBag, Sparkles, Store } from "lucide-react";
import LegalPage, { textLink, type LegalSection } from "@/components/legal/LegalPage";
import { pageMetadata } from "@/lib/seo";
import { getCommerceRules } from "@/lib/serverCatalog";
import { whatsappLink } from "@/lib/whatsapp";

export const metadata = pageMetadata(
  "Sobre a Blackstore",
  "Conheça a Blackstore: moda, beleza, conforto e estilo, com cuidado na seleção das peças e atendimento próximo.",
);

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const wholesale = (await getCommerceRules())?.enabled === true;

  const sections: LegalSection[] = [
    {
      id: "nossa-essencia",
      title: "Nossa essência",
      icon: Sparkles,
      content: (
        <p>
          A Blackstore reúne moda, beleza, conforto e estilo em peças pensadas para mulheres que
          valorizam presença e autenticidade. Da moda fitness aos vestidos, queremos que você se
          sinta bem no treino, na rotina e nas ocasiões especiais.
        </p>
      ),
    },
    {
      id: "selecao",
      title: "Cuidado na seleção",
      icon: Gem,
      content: (
        <p>
          Escolhemos as peças com atenção à qualidade, ao caimento e ao conforto. Na página de cada
          produto você encontra fotos, tamanhos disponíveis e preço para decidir com calma.
        </p>
      ),
    },
    {
      id: "atendimento-e-transparencia",
      title: "Atendimento e transparência",
      icon: Handshake,
      content: (
        <>
          <p>
            Estamos disponíveis para tirar dúvidas antes e depois da compra. Preço, frete e prazos
            aparecem antes de você confirmar o pedido.
          </p>
          <p>
            Conheça também nossos <Link href="/termos" prefetch={false} className={textLink}>Termos de Serviço</Link>,
            a política de <Link href="/trocas" prefetch={false} className={textLink}>Trocas e Devoluções</Link> e
            a de <Link href="/privacidade" prefetch={false} className={textLink}>Privacidade</Link>.
          </p>
        </>
      ),
    },
    {
      id: "comprar-online",
      title: "Comprar pela internet",
      icon: ShoppingBag,
      content: (
        <>
          <p>
            Escolha as peças, calcule o frete pelo CEP, pague com PIX ou cartão de crédito e
            acompanhe o pedido na sua conta.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link href="/catalog" className="bs-btn bs-btn-secondary">Conhecer o catálogo</Link>
            <a
              href={whatsappLink("Olá! Quero conhecer a Blackstore.")}
              target="_blank"
              rel="noopener noreferrer"
              className="bs-btn bs-btn-secondary"
            >
              Conversar pelo WhatsApp
            </a>
          </div>
        </>
      ),
    },
    {
      id: "varejo-e-atacado",
      title: wholesale ? "Varejo e atacado" : "Para você e para revender",
      icon: Store,
      content: wholesale ? (
        <>
          <p>
            Atendemos tanto quem compra uma peça para si quanto quem compra em quantidade. As
            condições de atacado aparecem na própria página.
          </p>
          <Link href="/atacado" prefetch={false} className="bs-btn bs-btn-primary">
            Comprar no atacado
          </Link>
        </>
      ) : (
        <p>
          Atendemos o varejo pela loja. Para saber sobre compras em quantidade, fale com a gente
          pelos canais abaixo.
        </p>
      ),
    },
  ];

  return (
    <LegalPage
      path="/sobre"
      eyebrow="Nossa marca"
      title="Sobre a Blackstore"
      intro={<p>Moda, beleza, conforto e estilo, com a praticidade de comprar pela internet.</p>}
      sections={sections}
      subject="Conhecer a Blackstore"
    />
  );
}
