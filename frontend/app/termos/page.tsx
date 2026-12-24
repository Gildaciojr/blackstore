import Link from "next/link";
import { BadgePercent, Copyright, CreditCard, Headset, PackageCheck, RotateCcw, Scale, ShoppingBag, Store, Tag, Truck, User, MapPin } from "lucide-react";
import LegalPage, { textLink, type LegalSection } from "@/components/legal/LegalPage";
import { STORE_CNPJ, STORE_NAME } from "@/lib/contact";
import { brl, preparationMessage } from "@/lib/commerce";
import { pageMetadata } from "@/lib/seo";
import { getCommerceRules } from "@/lib/serverCatalog";

export const metadata = pageMetadata(
  "Termos de Serviço",
  "Condições de compra na Blackstore: cadastro, preços, atacado, cupons, pagamento, preparação, entrega e trocas.",
);

export const dynamic = "force-dynamic";

export default async function TermsPage() {
  const rules = await getCommerceRules();
  const link = (href: string, label: string) => (
    <Link href={href} prefetch={false} className={textLink}>{label}</Link>
  );

  const sections: LegalSection[] = [
    {
      id: "uso",
      title: "Uso da loja",
      icon: ShoppingBag,
      content: (
        <p>
          Estes termos se aplicam à navegação e às compras na {STORE_NAME} (CNPJ {STORE_CNPJ}), em blackstore.cloud. Use o site de forma
          lícita, sem tentar acessar contas de terceiros ou prejudicar o funcionamento da loja.
        </p>
      ),
    },
    {
      id: "cadastro",
      title: "Cadastro",
      icon: User,
      content: (
        <p>
          Para comprar é preciso ter uma conta. Informe dados verdadeiros, mantenha-os atualizados e
          guarde sua senha. Veja como tratamos os dados na {link("/privacidade", "Política de Privacidade")}.
        </p>
      ),
    },
    {
      id: "produtos",
      title: "Produtos, tamanhos e preços",
      icon: Tag,
      content: (
        <p>
          Cada produto mostra fotos, tamanhos e preços, que podem variar entre tamanhos. As cores podem
          parecer um pouco diferentes conforme a tela. Vale o preço apresentado na confirmação do
          pedido; mudanças posteriores não alteram compras já feitas.
        </p>
      ),
    },
    {
      id: "varejo",
      title: "Compras no varejo",
      icon: Store,
      content: <p>No varejo não há quantidade mínima. Antes de pagar, revise itens, tamanhos, endereço, frete e total.</p>,
    },
    {
      id: "atacado",
      title: "Compras no atacado",
      icon: PackageCheck,
      content: rules?.enabled ? (
        <>
          <ul>
            <li>Mínimo de <strong>{rules.wholesaleMinPieces} peças</strong> participantes, combinando modelos e tamanhos.</li>
            <li>Desconto de <strong>{brl(rules.wholesaleDiscountCents / 100)} por peça</strong> participante.</li>
            <li>Cupons não se acumulam sobre peças de atacado.</li>
            <li>A sacola pode misturar peças de varejo e atacado.</li>
          </ul>
          <p>Valem as condições exibidas na {link("/atacado", "página de atacado")} no momento da compra.</p>
        </>
      ) : (
        <p>
          Quando a venda no atacado estiver ativa, a quantidade mínima, o desconto e as demais
          condições serão exibidos na própria loja antes da compra.
        </p>
      ),
    },
    {
      id: "cupons",
      title: "Cupons e promoções",
      icon: BadgePercent,
      content: (
        <p>
          Cada cupom segue a validade, o limite de usos e as condições informadas na oferta. O desconto
          aplicado aparece antes do pagamento. Cupons não têm valor em dinheiro.
        </p>
      ),
    },
    {
      id: "pagamento",
      title: "Pagamento",
      icon: CreditCard,
      content: (
        <p>
          Aceitamos PIX e cartão de crédito, processados pelo PagBank. O pedido é confirmado somente
          depois da aprovação do pagamento. Cobranças não pagas no prazo ou recusadas não geram envio.
        </p>
      ),
    },
    {
      id: "preparacao-e-envio",
      title: "Preparação e envio",
      icon: PackageCheck,
      content: (
        <>
          <p>{preparationMessage(rules?.preparationMinDays ?? 2, rules?.preparationMaxDays ?? 3)}</p>
          <p>
            Se não for possível fornecer algum item, entraremos em contato para combinar a solução,
            como novo prazo, outra opção escolhida por você ou cancelamento com devolução do valor.
            Nenhum produto é substituído sem a sua concordância, e seus direitos legais, incluindo
            exigir o cumprimento da oferta, são mantidos.
          </p>
        </>
      ),
    },
    {
      id: "frete",
      title: "Frete e prazo de entrega",
      icon: Truck,
      content: (
        <p>
          O valor e o prazo estimado são calculados pelo CEP e exibidos antes do pagamento. O prazo do
          frete se soma ao de preparação. Confira o endereço com atenção.
        </p>
      ),
    },
    {
      id: "acompanhamento",
      title: "Acompanhamento do pedido",
      icon: MapPin,
      content: (
        <p>
          Consulte a situação em {link("/account/orders", "Meus pedidos")}. O código de rastreio aparece
          quando disponível.
        </p>
      ),
    },
    {
      id: "trocas",
      title: "Trocas e devoluções",
      icon: RotateCcw,
      content: (
        <p>
          Você tem direito de arrependimento em até 7 dias corridos após o recebimento, além dos
          direitos relacionados a defeitos. Os detalhes estão em {link("/trocas", "Trocas e Devoluções")}.
        </p>
      ),
    },
    {
      id: "propriedade-intelectual",
      title: "Propriedade intelectual",
      icon: Copyright,
      content: (
        <p>
          A marca Blackstore, o layout, os textos e as imagens do site não podem ser copiados ou usados
          comercialmente sem autorização de quem detém os direitos.
        </p>
      ),
    },
    {
      id: "atendimento-e-lei",
      title: "Atendimento e legislação",
      icon: Headset,
      content: (
        <p>
          Dúvidas e reclamações podem ser enviadas pelos canais abaixo. Aplica-se a lei brasileira,
          incluindo o Código de Defesa do Consumidor, e nada nestes termos limita direitos legais.
        </p>
      ),
    },
    {
      id: "alteracoes",
      title: "Alterações dos termos",
      icon: Scale,
      content: <p>Os termos podem ser atualizados. Cada compra segue as condições vigentes na data do pedido.</p>,
    },
  ];

  return (
    <LegalPage
      path="/termos"
      eyebrow="Condições de compra"
      title="Termos de Serviço"
      intro={<p>As regras para comprar na Blackstore, em linguagem direta.</p>}
      sections={sections}
      subject="Dúvida sobre os termos de serviço"
    />
  );
}
